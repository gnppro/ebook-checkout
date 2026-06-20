import { PDFDocument } from 'pdf-lib';
import { PdfService } from './pdf.service';

async function createTemplateWithFields(fieldNames: string[]): Promise<Buffer> {
  const pdfDoc = await PDFDocument.create();
  const page = pdfDoc.addPage([400, 400]);
  const form = pdfDoc.getForm();

  fieldNames.forEach((name, index) => {
    const field = form.createTextField(name);
    field.addToPage(page, {
      x: 20,
      y: 350 - index * 40,
      width: 200,
      height: 24,
    });
  });

  return Buffer.from(await pdfDoc.save());
}

describe('PdfService', () => {
  let service: PdfService;

  beforeEach(() => {
    service = new PdfService();
  });

  it('fills form fields with variable values and flattens the form', async () => {
    const template = await createTemplateWithFields([
      'protagonistName',
      'city',
    ]);

    const output = await service.injectVariables(template, {
      protagonistName: 'Alice',
      city: 'Paris',
    });

    const resultDoc = await PDFDocument.load(output);
    // Flattening removes all form fields, baking values into page content
    expect(resultDoc.getForm().getFields()).toHaveLength(0);
  });

  it('skips variables with no matching form field without throwing', async () => {
    const template = await createTemplateWithFields(['protagonistName']);

    const output = await service.injectVariables(template, {
      protagonistName: 'Alice',
      unknownField: 'ignored',
    });

    const resultDoc = await PDFDocument.load(output);
    expect(resultDoc.getForm().getFields()).toHaveLength(0);
  });

  it('returns a valid PDF buffer', async () => {
    const template = await createTemplateWithFields(['city']);

    const output = await service.injectVariables(template, { city: 'Paris' });

    expect(Buffer.isBuffer(output)).toBe(true);
    expect(output.subarray(0, 5).toString()).toBe('%PDF-');
  });
});
