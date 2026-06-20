import { Injectable, Logger } from '@nestjs/common';
import { PDFDocument } from 'pdf-lib';

@Injectable()
export class PdfService {
  private readonly logger = new Logger(PdfService.name);

  /**
   * Fills PDF form text fields matching the variable keys, then flattens
   * the form so the values become static page content.
   */
  async injectVariables(
    templateBuffer: Buffer,
    variables: Record<string, string>,
  ): Promise<Buffer> {
    const pdfDoc = await PDFDocument.load(templateBuffer);
    const form = pdfDoc.getForm();

    for (const [key, value] of Object.entries(variables)) {
      try {
        const field = form.getTextField(key);
        field.setText(value);
        field.enableReadOnly();
      } catch {
        this.logger.warn(`PDF template has no text field "${key}", skipping`);
      }
    }

    form.flatten();
    return Buffer.from(await pdfDoc.save());
  }
}
