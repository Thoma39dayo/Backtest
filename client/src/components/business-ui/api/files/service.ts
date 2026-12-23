'use client';
import { getDataloom } from '@lark-apaas/client-toolkit/dataloom';
import { getDefaultBucketId } from '@lark-apaas/client-toolkit/tools/storage';

export interface UploadFileData {
  id: string;
  filePath: string;
  bucketId: string;
  url: string;
}

/**
 * 上传文件到应用默认存储桶。
 *
 * 写入语义（完整口径见 client-builtins-file-storage-service/references/storage.md「写入与替换语义」）：
 * - 不给 `filePath`：每次新建对象，不覆盖、不去重、不回收旧对象。
 * - 给上次上传返回的对象路径（本函数返回的 `filePath`）：原位替换该对象位置。内部已把对象路径与
 *   覆盖语义一并交给底层写入，调用方不必再传第二个开关。该语义的适用边界（含无用户身份的调用）
 *   以该节为准。
 * - 返回的对象路径可留存复用：要支持后续替换，须保留本次返回的 `filePath`。
 */
export async function uploadFile(
  file: File,
  filePath?: string,
): Promise<UploadFileData> {
  const dataloom = await getDataloom();
  const bucket = dataloom.storage.from(getDefaultBucketId());

  const result = filePath
    ? await bucket.uploadFile(file, { filePath, upsert: true })
    : await bucket.uploadFile(file);

  if (result.error) {
    throw result.error;
  }

  return {
    id: result.data.id,
    filePath: result.data.file_path,
    bucketId: result.data.bucket_id,
    url: result.data.download_url,
  };
}
