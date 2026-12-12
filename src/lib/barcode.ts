import {
  BarcodeFormat,
  BinaryBitmap,
  DecodeHintType,
  HTMLCanvasElementLuminanceSource,
  HybridBinarizer,
  MultiFormatReader,
} from '@zxing/library';

export type SupportedBarcodeFormat = 'EAN-13' | 'EAN-8' | 'UPC-A' | 'UPC-E' | 'Code 128';

export const SUPPORTED_BARCODE_FORMATS: readonly SupportedBarcodeFormat[] = [
  'EAN-13',
  'EAN-8',
  'UPC-A',
  'UPC-E',
  'Code 128',
];

const ZXING_FORMATS = [
  BarcodeFormat.EAN_13,
  BarcodeFormat.EAN_8,
  BarcodeFormat.UPC_A,
  BarcodeFormat.UPC_E,
  BarcodeFormat.CODE_128,
];

interface NativeBarcodeDetection {
  rawValue?: string;
  format?: string;
}

interface NativeBarcodeDetectorCtor {
  new (options?: { formats?: string[] }): {
    detect: (source: CanvasImageSource) => Promise<NativeBarcodeDetection[]>;
  };
}

export function normalizeBarcode(raw: string): string {
  return raw.replace(/[\r\n\t\0]/g, '').trim();
}

export function isValidBarcode(raw: string): boolean {
  const normalized = normalizeBarcode(raw);
  return /^[\x21-\x7E]{4,64}$/.test(normalized);
}

export function classifyBarcodeFormat(raw: string): SupportedBarcodeFormat | null {
  const code = normalizeBarcode(raw);
  if (!isValidBarcode(code)) return null;
  if (/^\d{13}$/.test(code)) return 'EAN-13';
  if (/^\d{8}$/.test(code)) return 'EAN-8';
  if (/^\d{12}$/.test(code)) return 'UPC-A';
  if (/^\d{6,7}$/.test(code)) return 'UPC-E';
  return 'Code 128';
}

export function isCameraSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    Boolean(window.isSecureContext) &&
    typeof navigator !== 'undefined' &&
    Boolean(navigator.mediaDevices?.getUserMedia)
  );
}

function mapZxingFormat(format: BarcodeFormat): SupportedBarcodeFormat {
  switch (format) {
    case BarcodeFormat.EAN_13:
      return 'EAN-13';
    case BarcodeFormat.EAN_8:
      return 'EAN-8';
    case BarcodeFormat.UPC_A:
      return 'UPC-A';
    case BarcodeFormat.UPC_E:
      return 'UPC-E';
    default:
      return 'Code 128';
  }
}

function mapNativeFormat(format: string | undefined, code: string): SupportedBarcodeFormat {
  switch (format) {
    case 'ean_13':
      return 'EAN-13';
    case 'ean_8':
      return 'EAN-8';
    case 'upc_a':
      return 'UPC-A';
    case 'upc_e':
      return 'UPC-E';
    case 'code_128':
      return 'Code 128';
    default:
      return classifyBarcodeFormat(code) ?? 'Code 128';
  }
}

export interface DecodedBarcodeResult {
  code: string;
  format: SupportedBarcodeFormat;
}

export class OfflineBarcodeDecoder {
  private readonly reader: MultiFormatReader;
  private readonly nativeDetector: InstanceType<NativeBarcodeDetectorCtor> | null;

  constructor() {
    this.reader = new MultiFormatReader();
    const hints = new Map<DecodeHintType, unknown>();
    hints.set(DecodeHintType.POSSIBLE_FORMATS, ZXING_FORMATS);
    hints.set(DecodeHintType.TRY_HARDER, true);
    this.reader.setHints(hints);

    const DetectorCtor = (
      typeof window !== 'undefined'
        ? (window as unknown as { BarcodeDetector?: NativeBarcodeDetectorCtor }).BarcodeDetector
        : undefined
    );
    if (DetectorCtor) {
      try {
        this.nativeDetector = new DetectorCtor({
          formats: ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128'],
        });
      } catch {
        this.nativeDetector = null;
      }
    } else {
      this.nativeDetector = null;
    }
  }

  async decodeCanvas(canvas: HTMLCanvasElement): Promise<DecodedBarcodeResult | null> {
    if (this.nativeDetector) {
      try {
        const detections = await this.nativeDetector.detect(canvas);
        const match = detections.find((d) => d.rawValue && isValidBarcode(d.rawValue));
        if (match?.rawValue) {
          const code = normalizeBarcode(match.rawValue);
          return {
            code,
            format: mapNativeFormat(match.format, code),
          };
        }
      } catch {
        // Fall back to pure-JS ZXing decoder
      }
    }

    try {
      const luminance = new HTMLCanvasElementLuminanceSource(canvas);
      const bitmap = new BinaryBitmap(new HybridBinarizer(luminance));
      const result = this.reader.decodeWithState(bitmap);
      const code = normalizeBarcode(result.getText());
      if (!isValidBarcode(code)) return null;
      return {
        code,
        format: mapZxingFormat(result.getBarcodeFormat()),
      };
    } catch {
      return null;
    } finally {
      this.reader.reset();
    }
  }
}
