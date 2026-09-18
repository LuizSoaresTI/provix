import { Injectable, Logger } from '@nestjs/common';
import { PDFDocument } from 'pdf-lib';

@Injectable()
export class PdfService {
  private readonly logger = new Logger(PdfService.name);

  async mergePdfs(buffers: Buffer[]): Promise<Buffer> {
    const merged = await PDFDocument.create();
    for (const buf of buffers) {
      const doc = await PDFDocument.load(buf, { ignoreEncryption: true });
      const copied = await merged.copyPages(doc, doc.getPageIndices());
      copied.forEach((page) => merged.addPage(page));
    }
    return Buffer.from(await merged.save());
  }

  async htmlToPdf(html: string): Promise<Buffer> {
    return this.htmlToPdfSized(html, {
      format: 'A4',
      margin: { top: '2cm', bottom: '2cm', left: '2cm', right: '2cm' },
    });
  }

  async htmlToPdfSized(
    html: string,
    options: {
      format?: string;
      width?: string;
      height?: string;
      margin?: { top: string; bottom: string; left: string; right: string };
      preferCSSPageSize?: boolean;
    },
  ): Promise<Buffer> {
    try {
      const chromium = require('@sparticuz/chromium');
      const puppeteer = require('puppeteer-core');

      const browser = await puppeteer.launch({
        args: chromium.args,
        defaultViewport: chromium.defaultViewport,
        executablePath: await chromium.executablePath(),
        headless: true,
      });

      const page = await browser.newPage();
      await page.setContent(html, { waitUntil: 'networkidle0' });

      const margin = options.margin ?? { top: '0', bottom: '0', left: '0', right: '0' };
      const pdfOptions: Record<string, unknown> = {
        printBackground: true,
        margin,
      };

      if (options.preferCSSPageSize) {
        pdfOptions.preferCSSPageSize = true;
      } else if (options.width && options.height) {
        pdfOptions.width = options.width;
        pdfOptions.height = options.height;
      } else {
        pdfOptions.format = options.format || 'A4';
      }

      const pdf = await page.pdf(pdfOptions);

      await browser.close();
      return Buffer.from(pdf);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.error(`Erro ao gerar PDF: ${message}`);
      throw error;
    }
  }
}
