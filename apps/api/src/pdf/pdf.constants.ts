export const PDF_GENERATION_QUEUE = 'pdf-generation';
export const PDF_GENERATION_JOB = 'generate-pdf';

export const PDF_JOB_OPTIONS = {
  attempts: 3,
  backoff: { type: 'exponential', delay: 5000 },
} as const;

export interface GeneratePdfJobData {
  orderId: string;
}
