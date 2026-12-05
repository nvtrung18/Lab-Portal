import { apiClient } from '../../../shared/api';
import type { Response } from '../../../shared/types';
import type { KnowledgeDocumentRequest, KnowledgeDocumentResponse, KnowledgeExtractedText } from '../types';

/** File scan cần nhận dạng chữ (OCR) có thể mất vài phút, nên chờ lâu hơn mặc định (backend giới hạn 240 giây). */
const EXTRACT_TIMEOUT_MS = 300_000;

/** Gửi file lên để trích văn bản (PDF/DOCX/ảnh/TXT…). Chỉ trả văn bản để xem trước, chưa lưu gì. */
export async function extractKnowledgeFile(file: File) {
  const data = new FormData();
  data.append('file', file);
  const response = await apiClient.post<Response<KnowledgeExtractedText>>('/api/ai/rag/documents/extract', data, {
    timeout: EXTRACT_TIMEOUT_MS,
  });
  return response.data.data;
}

export async function ingestKnowledgeDocument(request: KnowledgeDocumentRequest) {
  const response = await apiClient.post<Response<KnowledgeDocumentResponse>>('/api/ai/rag/documents', request);
  return response.data.data;
}

export async function reindexKnowledgeDocument(documentId: number, request: KnowledgeDocumentRequest) {
  const response = await apiClient.put<Response<KnowledgeDocumentResponse>>(`/api/ai/rag/documents/${documentId}`, request);
  return response.data.data;
}

export async function revokeKnowledgeDocument(documentId: number) {
  await apiClient.delete(`/api/ai/rag/documents/${documentId}`);
}
