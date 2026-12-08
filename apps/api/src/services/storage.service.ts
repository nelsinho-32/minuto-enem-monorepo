import fs from "fs";
import path from "path";
import crypto from "crypto";
import {
  S3Client,
  PutObjectCommand,
  DeleteObjectCommand,
} from "@aws-sdk/client-s3";
import {
  AppError,
  BadRequestError,
  UnprocessableEntityError,
} from "../errors/AppError";
import { prisma } from "../lib/prisma";

export interface StoredFile {
  fileUrl: string;
  originalName: string;
  size: number;
  mimeType: string;
  fileName: string;
  storageKey?: string;
  sha256?: string;
  width?: number | null;
  height?: number | null;
  auditId?: string | null;
}

export interface StorageSaveOptions {
  subfolder?: string;
  allowedExtensions?: string[];
  allowedMimePrefixes?: string[];
  maxSizeBytes?: number;
  maxImageDimensionPx?: number;
  minImageDimensionPx?: number;
  uploadedById?: string | null;
  skipMagicBytesCheck?: boolean;
}

export type StorageProviderType = "local" | "s3" | "r2" | "supabase" | "minio";

export interface IStorageService {
  saveFile(
    file: Express.Multer.File,
    subfolderOrOptions?: string | StorageSaveOptions
  ): Promise<StoredFile>;
  deleteFile(fileUrlOrPath: string): Promise<boolean>;
  getPublicUrl(fileName: string, subfolder?: string): string;
}

export interface ImageDimensions {
  width: number;
  height: number;
}

const EICAR_SIGNATURE =
  "X5O!P%@AP[4\\PZX54(P^)7CC)7}$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*";

/**
 * Detecta o MIME real do arquivo através de assinatura binária (magic bytes),
 * bloqueando falsificação de extensão (ex.: executável renomeado para .pdf ou .png).
 */
export function sniffRealMimeType(buffer: Buffer): string | null {
  if (!buffer || buffer.length < 4) return null;

  // Bloqueio explícito de binários executáveis (PE/MZ e ELF)
  if (
    (buffer[0] === 0x4d && buffer[1] === 0x5a) ||
    (buffer[0] === 0x7f &&
      buffer[1] === 0x45 &&
      buffer[2] === 0x4c &&
      buffer[3] === 0x46)
  ) {
    return "application/x-executable";
  }

  // PDF: %PDF-
  if (
    buffer.length >= 5 &&
    buffer[0] === 0x25 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x44 &&
    buffer[3] === 0x46 &&
    buffer[4] === 0x2d
  ) {
    return "application/pdf";
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return "image/png";
  }

  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return "image/jpeg";
  }

  // RIFF containers (WebP e WAV)
  if (
    buffer.length >= 12 &&
    buffer.toString("ascii", 0, 4) === "RIFF"
  ) {
    const format = buffer.toString("ascii", 8, 12);
    if (format === "WEBP") return "image/webp";
    if (format === "WAVE") return "audio/wav";
  }

  // ISO BMFF (HEIC / HEIF / M4A / MP4): 'ftyp' no offset 4
  if (buffer.length >= 12 && buffer.toString("ascii", 4, 8) === "ftyp") {
    const brand = buffer.toString("ascii", 8, 12).toLowerCase();
    if (brand.startsWith("hei") || brand.startsWith("mif1")) {
      return "image/heic";
    }
    if (brand.startsWith("m4a")) {
      return "audio/mp4";
    }
    return "video/mp4";
  }

  // WebM / Matroska EBML: 1A 45 DF A3
  if (
    buffer[0] === 0x1a &&
    buffer[1] === 0x45 &&
    buffer[2] === 0xdf &&
    buffer[3] === 0xa3
  ) {
    return "audio/webm";
  }

  // OGG: OggS
  if (buffer.toString("ascii", 0, 4) === "OggS") {
    return "audio/ogg";
  }

  // MP3: ID3 ou frame sync FF FB / FF F3 / FF F2
  if (
    buffer.toString("ascii", 0, 3) === "ID3" ||
    (buffer[0] === 0xff && (buffer[1] & 0xe0) === 0xe0)
  ) {
    return "audio/mpeg";
  }

  return null;
}

/**
 * Extrai dimensões reais (largura x altura) diretamente dos headers PNG, JPEG ou WebP.
 */
export function extractImageDimensions(
  buffer: Buffer,
  mimeType: string
): ImageDimensions | null {
  try {
    if (mimeType === "image/png" && buffer.length >= 24) {
      const width = buffer.readUInt32BE(16);
      const height = buffer.readUInt32BE(20);
      return width > 0 && height > 0 ? { width, height } : null;
    }

    if (mimeType === "image/webp" && buffer.length >= 30) {
      const chunkHeader = buffer.toString("ascii", 12, 16);
      if (chunkHeader === "VP8 " && buffer.length >= 30) {
        const width = buffer.readUInt16LE(26) & 0x3fff;
        const height = buffer.readUInt16LE(28) & 0x3fff;
        return width > 0 && height > 0 ? { width, height } : null;
      }
      if (chunkHeader === "VP8L" && buffer.length >= 25) {
        const b0 = buffer[21];
        const b1 = buffer[22];
        const b2 = buffer[23];
        const b3 = buffer[24];
        const width = 1 + (((b1 & 0x3f) << 8) | b0);
        const height = 1 + (((b3 & 0x0f) << 10) | (b2 << 2) | ((b1 & 0xc0) >> 6));
        return width > 0 && height > 0 ? { width, height } : null;
      }
      if (chunkHeader === "VP8X" && buffer.length >= 30) {
        const width = 1 + buffer.readUIntLE(24, 3);
        const height = 1 + buffer.readUIntLE(27, 3);
        return width > 0 && height > 0 ? { width, height } : null;
      }
    }

    if (mimeType === "image/jpeg" && buffer.length >= 4) {
      let offset = 2;
      while (offset + 9 < buffer.length) {
        if (buffer[offset] !== 0xff) {
          offset++;
          continue;
        }
        const marker = buffer[offset + 1];
        if (marker === 0xd8 || marker === 0xd9) {
          offset += 2;
          continue;
        }
        const blockLength = buffer.readUInt16BE(offset + 2);
        if (blockLength < 2) break;

        // SOF0..SOF3, SOF5..SOF7, SOF9..SOF11, SOF13..SOF15
        if (
          (marker >= 0xc0 && marker <= 0xc3) ||
          (marker >= 0xc5 && marker <= 0xc7) ||
          (marker >= 0xc9 && marker <= 0xcb) ||
          (marker >= 0xcd && marker <= 0xcf)
        ) {
          const height = buffer.readUInt16BE(offset + 5);
          const width = buffer.readUInt16BE(offset + 7);
          return width > 0 && height > 0 ? { width, height } : null;
        }
        offset += 2 + blockLength;
      }
    }
  } catch {
    return null;
  }
  return null;
}

/**
 * Varredura preventiva contra malware, assinaturas EICAR, scripts executáveis embutidos em PDFs
 * e integração opcional com scanner antivírus externo (ClamAV REST / webhook corporativo).
 */
export async function scanBufferForThreats(
  buffer: Buffer,
  mimeType: string,
  originalName: string
): Promise<"CLEAN" | "SKIPPED"> {
  const sampleText = buffer
    .subarray(0, Math.min(buffer.length, 65536))
    .toString("latin1");

  if (sampleText.includes(EICAR_SIGNATURE)) {
    throw new UnprocessableEntityError(
      "Upload bloqueado pela varredura de segurança (assinatura maliciosa detectada)."
    );
  }

  if (mimeType === "application/pdf") {
    // Bloqueia PDFs com ações automáticas de JavaScript malicioso (/OpenAction + /JavaScript)
    if (/\/JavaScript\b/i.test(sampleText) || /\/JS\b/i.test(sampleText)) {
      throw new UnprocessableEntityError(
        "Documento PDF rejeitado por conter scripts ativos embutidos (/JavaScript)."
      );
    }
  }

  const avWebhookUrl = process.env.AV_SCAN_WEBHOOK_URL?.trim();
  if (avWebhookUrl) {
    const response = await fetch(avWebhookUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/octet-stream",
        "X-File-Name": encodeURIComponent(originalName),
        "X-Mime-Type": mimeType,
      },
      body: new Uint8Array(buffer),
    });

    if (!response.ok) {
      throw new UnprocessableEntityError(
        "O arquivo não passou na verificação antivírus obrigatória."
      );
    }

    const result = (await response.json().catch(() => ({}))) as {
      clean?: boolean;
      threat?: string;
    };
    if (result.clean === false) {
      throw new UnprocessableEntityError(
        `Upload bloqueado pelo antivírus (${result.threat || "ameaça detectada"}).`
      );
    }
    return "CLEAN";
  }

  return "CLEAN";
}

function extensionForMime(mimeType: string, fallbackExt: string): string {
  switch (mimeType) {
    case "application/pdf":
      return ".pdf";
    case "image/png":
      return ".png";
    case "image/jpeg":
      return ".jpg";
    case "image/webp":
      return ".webp";
    case "image/heic":
      return ".heic";
    case "audio/webm":
      return ".webm";
    case "audio/mpeg":
      return ".mp3";
    case "audio/mp4":
      return ".m4a";
    case "audio/wav":
      return ".wav";
    case "audio/ogg":
      return ".ogg";
    default:
      return fallbackExt || ".bin";
  }
}

function isMimeCompatibleWithExtension(mimeType: string, ext: string): boolean {
  const cleanExt = ext.toLowerCase();
  if (cleanExt === ".pdf") return mimeType === "application/pdf";
  if (cleanExt === ".png") return mimeType === "image/png";
  if (cleanExt === ".jpg" || cleanExt === ".jpeg") return mimeType === "image/jpeg";
  if (cleanExt === ".webp") return mimeType === "image/webp";
  if (cleanExt === ".heic" || cleanExt === ".heif") return mimeType === "image/heic";
  if (cleanExt === ".webm") return mimeType === "audio/webm" || mimeType === "video/webm";
  if (cleanExt === ".mp3") return mimeType === "audio/mpeg";
  if (cleanExt === ".m4a") return mimeType === "audio/mp4" || mimeType === "video/mp4";
  if (cleanExt === ".wav") return mimeType === "audio/wav";
  if (cleanExt === ".ogg") return mimeType === "audio/ogg";
  return true;
}

interface PreparedUploadFile {
  buffer: Buffer;
  uniqueFileName: string;
  storageKey: string;
  subfolder: string;
  mimeType: string;
  originalName: string;
  size: number;
  sha256: string;
  width: number | null;
  height: number | null;
  scanStatus: string;
  uploadedById: string | null;
  tempFilePath?: string;
}

async function prepareUploadFile(
  file: Express.Multer.File,
  subfolderOrOptions: string | StorageSaveOptions = "pdfs"
): Promise<PreparedUploadFile> {
  if (!file) {
    throw new BadRequestError("Nenhum arquivo recebido para armazenamento.");
  }

  const options: StorageSaveOptions =
    typeof subfolderOrOptions === "string"
      ? { subfolder: subfolderOrOptions }
      : subfolderOrOptions;

  const subfolder = (options.subfolder || "pdfs")
    .replace(/[^a-zA-Z0-9/_-]/g, "")
    .replace(/^\/+|\/+$/g, "") || "pdfs";

  let buffer: Buffer;
  if (file.buffer) {
    buffer = file.buffer;
  } else if (file.path) {
    buffer = await fs.promises.readFile(file.path);
  } else {
    throw new BadRequestError(
      "Estrutura do arquivo inválida: buffer ou caminho temporário não encontrado."
    );
  }

  const actualSize = buffer.length;
  if (actualSize === 0) {
    throw new BadRequestError("O arquivo enviado está vazio.");
  }

  const maxSizeBytes = options.maxSizeBytes ?? 15 * 1024 * 1024;
  if (actualSize > maxSizeBytes) {
    const maxMb = (maxSizeBytes / (1024 * 1024)).toFixed(1);
    throw new AppError(
      `Arquivo excede o limite máximo permitido de ${maxMb} MB.`,
      413,
      { code: "PAYLOAD_TOO_LARGE" }
    );
  }

  const sniffedMime = sniffRealMimeType(buffer);
  if (sniffedMime === "application/x-executable") {
    throw new UnprocessableEntityError(
      "Upload bloqueado: arquivos executáveis não são permitidos."
    );
  }

  if (!options.skipMagicBytesCheck && !sniffedMime) {
    throw new BadRequestError(
      "Não foi possível validar a assinatura binária (MIME real) do arquivo enviado."
    );
  }

  const resolvedMime = sniffedMime || file.mimetype || "application/octet-stream";
  const declaredExt = path.extname(file.originalname || "").toLowerCase();

  if (
    !options.skipMagicBytesCheck &&
    declaredExt &&
    !isMimeCompatibleWithExtension(resolvedMime, declaredExt)
  ) {
    throw new BadRequestError(
      `Assinatura real do arquivo (${resolvedMime}) não corresponde à extensão enviada (${declaredExt}).`
    );
  }

  const normalizedExt = extensionForMime(resolvedMime, declaredExt);

  if (options.allowedExtensions && options.allowedExtensions.length > 0) {
    const allowedSet = new Set(
      options.allowedExtensions.map((e) => e.toLowerCase())
    );
    if (!allowedSet.has(normalizedExt) && !(declaredExt && allowedSet.has(declaredExt))) {
      throw new BadRequestError(
        `Formato de arquivo não permitido (${normalizedExt}). Formatos aceitos: ${options.allowedExtensions.join(", ")}`
      );
    }
  }

  if (options.allowedMimePrefixes && options.allowedMimePrefixes.length > 0) {
    const matchesPrefix = options.allowedMimePrefixes.some((prefix) =>
      resolvedMime.startsWith(prefix)
    );
    if (!matchesPrefix) {
      throw new BadRequestError(
        `Tipo MIME não permitido (${resolvedMime}).`
      );
    }
  }

  let width: number | null = null;
  let height: number | null = null;
  if (resolvedMime.startsWith("image/")) {
    const dims = extractImageDimensions(buffer, resolvedMime);
    if (dims) {
      width = dims.width;
      height = dims.height;
      const maxDim = options.maxImageDimensionPx ?? 8000;
      const minDim = options.minImageDimensionPx ?? 16;
      if (width > maxDim || height > maxDim) {
        throw new BadRequestError(
          `Dimensões da imagem (${width}x${height}px) excedem o máximo permitido de ${maxDim}px.`
        );
      }
      if (width < minDim || height < minDim) {
        throw new BadRequestError(
          `Dimensões da imagem (${width}x${height}px) são inferiores ao mínimo permitido (${minDim}px).`
        );
      }
    }
  }

  const scanStatus = await scanBufferForThreats(
    buffer,
    resolvedMime,
    file.originalname || "arquivo"
  );

  // Nome 100% aleatório criptográfico (nunca reutiliza nome enviado pelo cliente no path)
  const uniqueFileName = `${crypto.randomUUID()}${normalizedExt}`;
  const storageKey = `${subfolder}/${uniqueFileName}`;
  const sha256 = crypto.createHash("sha256").update(buffer).digest("hex");

  return {
    buffer,
    uniqueFileName,
    storageKey,
    subfolder,
    mimeType: resolvedMime,
    originalName: path.basename(file.originalname || uniqueFileName),
    size: actualSize,
    sha256,
    width,
    height,
    scanStatus,
    uploadedById: options.uploadedById ?? null,
    tempFilePath: file.path,
  };
}

async function cleanupTempFile(tempFilePath?: string): Promise<void> {
  if (!tempFilePath) return;
  try {
    await fs.promises.unlink(tempFilePath);
  } catch {
    // Ignora falha ao remover temporário
  }
}

async function persistFileAuditRecord(params: {
  storageKey: string;
  fileUrl: string;
  provider: string;
  prepared: PreparedUploadFile;
}): Promise<string | null> {
  try {
    const created = await prisma.storedFileAudit.create({
      data: {
        storageKey: params.storageKey,
        fileUrl: params.fileUrl,
        provider: params.provider,
        subfolder: params.prepared.subfolder,
        originalName: params.prepared.originalName,
        mimeType: params.prepared.mimeType,
        sizeBytes: params.prepared.size,
        sha256: params.prepared.sha256,
        width: params.prepared.width,
        height: params.prepared.height,
        uploadedById: params.prepared.uploadedById,
        scanStatus: params.prepared.scanStatus,
      },
      select: { id: true },
    });
    return created.id;
  } catch {
    return null;
  }
}

async function markFileAuditDeleted(fileUrlOrKey: string): Promise<void> {
  try {
    await prisma.storedFileAudit.updateMany({
      where: {
        OR: [{ fileUrl: fileUrlOrKey }, { storageKey: fileUrlOrKey }],
        deletedAt: null,
      },
      data: {
        deletedAt: new Date(),
        isOrphan: false,
      },
    });
  } catch {
    // Fail-safe em ambientes unitários sem banco ativo
  }
}

export class LocalStorageService implements IStorageService {
  private baseDir: string;
  private publicPrefix: string;

  constructor(
    baseDir: string = path.resolve(process.cwd(), "uploads"),
    publicPrefix: string = "/uploads"
  ) {
    this.baseDir = baseDir;
    this.publicPrefix = publicPrefix;
    if (!fs.existsSync(this.baseDir)) {
      fs.mkdirSync(this.baseDir, { recursive: true });
    }
  }

  async saveFile(
    file: Express.Multer.File,
    subfolderOrOptions: string | StorageSaveOptions = "pdfs"
  ): Promise<StoredFile> {
    const prepared = await prepareUploadFile(file, subfolderOrOptions);
    const targetDir = path.join(this.baseDir, prepared.subfolder);
    await fs.promises.mkdir(targetDir, { recursive: true });

    const destinationPath = path.join(targetDir, prepared.uniqueFileName);
    await fs.promises.writeFile(destinationPath, prepared.buffer);
    await cleanupTempFile(prepared.tempFilePath);

    const fileUrl = this.getPublicUrl(prepared.uniqueFileName, prepared.subfolder);
    const auditId = await persistFileAuditRecord({
      storageKey: prepared.storageKey,
      fileUrl,
      provider: "local",
      prepared,
    });

    return {
      fileUrl,
      originalName: prepared.originalName,
      size: prepared.size,
      mimeType: prepared.mimeType,
      fileName: prepared.uniqueFileName,
      storageKey: prepared.storageKey,
      sha256: prepared.sha256,
      width: prepared.width,
      height: prepared.height,
      auditId,
    };
  }

  async deleteFile(fileUrlOrPath: string): Promise<boolean> {
    try {
      if (!fileUrlOrPath) return false;

      let relativePath = fileUrlOrPath;
      if (relativePath.startsWith(this.publicPrefix)) {
        relativePath = relativePath.slice(this.publicPrefix.length);
      }
      relativePath = relativePath.replace(/^\/+/, "");

      const resolvedBase = path.resolve(this.baseDir);
      const absolutePath = path.resolve(this.baseDir, relativePath);
      // Previne Path Traversal fora de baseDir
      if (!absolutePath.startsWith(resolvedBase)) {
        return false;
      }

      if (fs.existsSync(absolutePath)) {
        await fs.promises.unlink(absolutePath);
        await markFileAuditDeleted(fileUrlOrPath);
        return true;
      }
      return false;
    } catch {
      return false;
    }
  }

  getPublicUrl(fileName: string, subfolder: string = "pdfs"): string {
    const cleanSub = subfolder.replace(/^\/+|\/+$/g, "");
    return `${this.publicPrefix}/${cleanSub}/${fileName}`;
  }
}

export interface S3StorageConfig {
  bucket: string;
  region: string;
  accessKeyId: string;
  secretAccessKey: string;
  endpoint?: string;
  publicBaseUrl?: string;
  forcePathStyle?: boolean;
}

export class S3StorageService implements IStorageService {
  private client: S3Client;
  private bucket: string;
  private region: string;
  private endpoint?: string;
  private publicBaseUrl?: string;

  constructor(config: S3StorageConfig) {
    this.bucket = config.bucket;
    this.region = config.region;
    this.endpoint = config.endpoint?.replace(/\/+$/, "");
    this.publicBaseUrl = config.publicBaseUrl?.replace(/\/+$/, "");

    this.client = new S3Client({
      region: this.region,
      ...(this.endpoint ? { endpoint: this.endpoint } : {}),
      forcePathStyle:
        config.forcePathStyle !== undefined
          ? config.forcePathStyle
          : Boolean(this.endpoint),
      credentials: {
        accessKeyId: config.accessKeyId,
        secretAccessKey: config.secretAccessKey,
      },
    });
  }

  async saveFile(
    file: Express.Multer.File,
    subfolderOrOptions: string | StorageSaveOptions = "pdfs"
  ): Promise<StoredFile> {
    const prepared = await prepareUploadFile(file, subfolderOrOptions);

    await this.client.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: prepared.storageKey,
        Body: prepared.buffer,
        ContentType: prepared.mimeType,
        CacheControl: "public, max-age=31536000, immutable",
        Metadata: {
          sha256: prepared.sha256,
          uploadedby: prepared.uploadedById || "anonymous",
        },
      })
    );

    await cleanupTempFile(prepared.tempFilePath);

    const fileUrl = this.getPublicUrl(prepared.uniqueFileName, prepared.subfolder);
    const auditId = await persistFileAuditRecord({
      storageKey: prepared.storageKey,
      fileUrl,
      provider: activeProviderName,
      prepared,
    });

    return {
      fileUrl,
      originalName: prepared.originalName,
      size: prepared.size,
      mimeType: prepared.mimeType,
      fileName: prepared.uniqueFileName,
      storageKey: prepared.storageKey,
      sha256: prepared.sha256,
      width: prepared.width,
      height: prepared.height,
      auditId,
    };
  }

  private extractObjectKey(fileUrlOrPath: string): string | null {
    if (!fileUrlOrPath) return null;
    const clean = fileUrlOrPath.trim();

    if (this.publicBaseUrl && clean.startsWith(this.publicBaseUrl)) {
      return clean.slice(this.publicBaseUrl.length).replace(/^\/+/, "");
    }

    if (clean.startsWith("http://") || clean.startsWith("https://")) {
      try {
        const parsed = new URL(clean);
        let pathname = parsed.pathname.replace(/^\/+/, "");
        if (pathname.startsWith(`${this.bucket}/`)) {
          pathname = pathname.slice(this.bucket.length + 1);
        }
        return pathname || null;
      } catch {
        return null;
      }
    }

    return clean.replace(/^\/+/, "");
  }

  async deleteFile(fileUrlOrPath: string): Promise<boolean> {
    try {
      const key = this.extractObjectKey(fileUrlOrPath);
      if (!key) return false;

      await this.client.send(
        new DeleteObjectCommand({
          Bucket: this.bucket,
          Key: key,
        })
      );
      await markFileAuditDeleted(fileUrlOrPath);
      return true;
    } catch {
      return false;
    }
  }

  getPublicUrl(fileName: string, subfolder: string = "pdfs"): string {
    const cleanSub = subfolder.replace(/^\/+|\/+$/g, "");
    const key = `${cleanSub}/${fileName}`;

    if (this.publicBaseUrl) {
      return `${this.publicBaseUrl}/${key}`;
    }

    if (this.endpoint) {
      return `${this.endpoint}/${this.bucket}/${key}`;
    }

    return `https://${this.bucket}.s3.${this.region}.amazonaws.com/${key}`;
  }
}

let activeProviderName: StorageProviderType = "local";

export function getActiveStorageProviderName(): StorageProviderType {
  return activeProviderName;
}

export function createStorageService(): IStorageService {
  const rawProvider = (process.env.STORAGE_PROVIDER || "local").toLowerCase();
  const isProd = process.env.NODE_ENV === "production";
  const allowLocalInProd = process.env.ALLOW_LOCAL_STORAGE_IN_PROD === "true";

  if (["s3", "r2", "supabase", "minio"].includes(rawProvider)) {
    const bucket = process.env.S3_BUCKET?.trim();
    const accessKeyId = process.env.S3_ACCESS_KEY_ID?.trim();
    const secretAccessKey = process.env.S3_SECRET_ACCESS_KEY?.trim();

    if (bucket && accessKeyId && secretAccessKey) {
      activeProviderName = rawProvider as StorageProviderType;
      return new S3StorageService({
        bucket,
        region:
          process.env.S3_REGION?.trim() ||
          (rawProvider === "r2" ? "auto" : "us-east-1"),
        accessKeyId,
        secretAccessKey,
        endpoint: process.env.S3_ENDPOINT?.trim() || undefined,
        publicBaseUrl: process.env.S3_PUBLIC_URL?.trim() || undefined,
        forcePathStyle:
          process.env.S3_FORCE_PATH_STYLE !== undefined
            ? process.env.S3_FORCE_PATH_STYLE === "true"
            : undefined,
      });
    }

    if (isProd && !allowLocalInProd) {
      throw new Error(
        `[StorageService] Em produção, STORAGE_PROVIDER="${rawProvider}" exige S3_BUCKET, S3_ACCESS_KEY_ID e S3_SECRET_ACCESS_KEY configurados.`
      );
    }

    console.warn(
      `⚠️ [StorageService] STORAGE_PROVIDER="${rawProvider}" configurado, porém faltam variáveis (S3_BUCKET, S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY). Usando LocalStorageService como fallback seguro.`
    );
  } else if (isProd && !allowLocalInProd) {
    throw new Error(
      "[StorageService] Armazenamento em disco local bloqueado em produção. Configure STORAGE_PROVIDER=s3 (ou r2/minio/supabase) ou defina ALLOW_LOCAL_STORAGE_IN_PROD=true explicitamente."
    );
  }

  activeProviderName = "local";
  return new LocalStorageService();
}

export const storageService = createStorageService();

/**
 * Executa upload gerenciado com limpeza automática de arquivo órfão:
 * Caso a operação subsequente no banco falhe, remove imediatamente o arquivo recém-gravado
 * no provedor de storage e marca o registro de auditoria como removido.
 */
export async function withManagedUpload<T>(
  file: Express.Multer.File,
  options: string | StorageSaveOptions,
  operation: (stored: StoredFile) => Promise<T>,
  service: IStorageService = storageService
): Promise<T> {
  const stored = await service.saveFile(file, options);
  try {
    return await operation(stored);
  } catch (error) {
    const deleted = await service.deleteFile(stored.fileUrl).catch(() => false);
    if (!deleted && stored.auditId) {
      await prisma.storedFileAudit
        .update({
          where: { id: stored.auditId },
          data: { isOrphan: true },
        })
        .catch(() => {});
    }
    throw error;
  }
}

/**
 * Job de varredura e remoção de arquivos marcados como órfãos no Storage.
 */
export async function purgeOrphanStoredFiles(
  service: IStorageService = storageService
): Promise<{ purgedCount: number }> {
  const orphans = await prisma.storedFileAudit.findMany({
    where: { isOrphan: true, deletedAt: null },
    take: 100,
  });

  let purgedCount = 0;
  for (const item of orphans) {
    const ok = await service.deleteFile(item.fileUrl);
    if (ok) {
      purgedCount++;
    }
  }
  return { purgedCount };
}
