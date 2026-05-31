import { Capacitor } from '@capacitor/core';
import { Directory, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import type { AttachmentMeta } from '../domain/types';

export function sanitizeFileName(value: string): string {
  return value.replace(/[\\/:*?"<>|]/g, '_').replace(/\s+/g, '_').slice(0, 60) || '未命名';
}

export function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

export async function downloadBlob(blob: Blob, fileName: string): Promise<void> {
  if (Capacitor.isNativePlatform()) {
    const dataUrl = await blobToDataUrl(blob);
    await downloadBase64File(dataUrl.split(',')[1] ?? '', fileName, blob.type);
    return;
  }

  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  anchor.click();
  URL.revokeObjectURL(url);
}

export async function downloadBase64File(base64: string, fileName: string, mimeType = 'application/octet-stream'): Promise<void> {
  if (Capacitor.isNativePlatform()) {
    const result = await Filesystem.writeFile({
      path: `exports/${fileName}`,
      data: base64,
      directory: Directory.Cache,
      recursive: true,
    });
    await Share.share({ title: fileName, url: result.uri, dialogTitle: '导出文件' });
    return;
  }

  await downloadBlob(base64ToBlob(base64, mimeType), fileName);
}

function base64ToBlob(base64: string, mimeType: string): Blob {
  const byteCharacters = atob(base64);
  const byteArrays: BlobPart[] = [];
  const sliceSize = 8192;

  for (let offset = 0; offset < byteCharacters.length; offset += sliceSize) {
    const slice = byteCharacters.slice(offset, offset + sliceSize);
    const buffer = new ArrayBuffer(slice.length);
    const bytes = new Uint8Array(buffer);
    for (let index = 0; index < slice.length; index += 1) {
      bytes[index] = slice.charCodeAt(index);
    }
    byteArrays.push(buffer);
  }

  return new Blob(byteArrays, { type: mimeType });
}

export function attachmentForStorage(attachment: AttachmentMeta): AttachmentMeta {
  return Capacitor.isNativePlatform() ? { ...attachment, dataUrl: undefined } : attachment;
}

export async function persistAttachmentFile(attachment: AttachmentMeta): Promise<AttachmentMeta> {
  if (!Capacitor.isNativePlatform() || !attachment.dataUrl) return attachment;

  await Filesystem.writeFile({
    path: attachment.storagePath,
    data: attachment.dataUrl.split(',')[1] ?? '',
    directory: Directory.Data,
    recursive: true,
  });

  return attachmentForStorage(attachment);
}

export async function hydrateAttachmentFile(attachment: AttachmentMeta): Promise<AttachmentMeta> {
  if (!Capacitor.isNativePlatform() || attachment.dataUrl) return attachment;

  try {
    const result = await Filesystem.readFile({
      path: attachment.storagePath,
      directory: Directory.Data,
    });
    if (typeof result.data !== 'string') return attachment;
    return {
      ...attachment,
      dataUrl: `data:${attachment.mimeType};base64,${result.data}`,
    };
  } catch {
    return attachment;
  }
}

export async function deleteAttachmentFile(attachment: AttachmentMeta): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;

  try {
    await Filesystem.deleteFile({
      path: attachment.storagePath,
      directory: Directory.Data,
    });
  } catch {
    // Metadata may outlive a manually removed file; deletion should remain idempotent.
  }
}

export async function clearAttachmentFiles(): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;

  try {
    await Filesystem.rmdir({
      path: 'attachments',
      directory: Directory.Data,
      recursive: true,
    });
  } catch {
    // No attachment directory yet.
  }
}

export async function compressImageIfNeeded(file: File): Promise<Blob> {
  if (!file.type.startsWith('image/')) return file;

  const dataUrl = await blobToDataUrl(file);
  const image = await new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('图片读取失败'));
    img.src = dataUrl;
  });

  const maxSide = 1080;
  const scale = Math.min(1, maxSide / Math.max(image.width, image.height));
  const width = Math.round(image.width * scale);
  const height = Math.round(image.height * scale);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  if (!context) return file;
  context.drawImage(image, 0, 0, width, height);

  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob ?? file), 'image/jpeg', 0.7);
  });
}
