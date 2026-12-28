import * as PDFLib from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';
import JSZip from 'jszip';
import * as pdfjsLib from 'pdfjs-dist/legacy/build/pdf.min.mjs';
import * as qpdf from '@neslinesli93/qpdf-wasm';
import Tesseract from 'tesseract.js';
Object.assign(window, { PDFLib, fontkit, JSZip, pdfjsLib, Tesseract, qpdfCreate: qpdf.default || qpdf });
