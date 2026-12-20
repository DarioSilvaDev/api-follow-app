/**
 * Vectores de prueba para validador VIN (formato - D-145).
 * SIN dígito verificador. SOLO longitud 17 y caracteres [A-HJ-NPR-Z0-9] sin I,O,Q.
 * Los últimos 6 usan el mismo alfabeto con longitud 6.
 */
import {
  effectiveVinLast6,
  isValidVin,
  isValidVinLast6,
  normalizeVin,
  normalizeVinLast6,
} from './vin';

describe('vin validation (format only)', () => {
  const VALID_VINS = [
    '1HGCM82633A123456',
    '1FTFW1ET7BFB12345',
    '5YJ3E1EA7HF123456',
    'JM1NC2MF8F0134567',
    'WVWZZZ1HZKW123456',
    '2HGES267X5H123456',
    '1GNEK13ZX3R123456',
  ];

  const INVALID_VINS = [
    '1HGCM82633A12345', // 16 chars
    '1HGCM82633A1234567', // 18 chars
    '1HGCM8263I123456', // contains I
    '1HGCM8263O123456', // contains O
    '1HGCM8263Q123456', // contains Q
    '1HGCM8263 123456', // space (16 chars al quitar el espacio)
    '1HGCM8263-123456', // dash (16 chars al quitar el guion)
    '1HGCM8263*123456', // symbol
    'VIN1234567890ABCD', // contains I (invalid)
    '',
  ];

  it('normalizeVin trims, uppercases and removes spaces/dashes', () => {
    expect(normalizeVin('  1HGCM82633A123456  ')).toBe('1HGCM82633A123456');
    expect(normalizeVin(' 1hg-cm8 2633a123456 ')).toBe('1HGCM82633A123456');
  });

  it('accepts valid format VINs', () => {
    for (const v of VALID_VINS) {
      expect(isValidVin(v)).toBe(true);
    }
  });

  it('rejects invalid format VINs', () => {
    for (const v of INVALID_VINS) {
      expect(isValidVin(v)).toBe(false);
    }
  });

  describe('últimos 6', () => {
    it('normalizeVinLast6 trims, uppercases and removes spaces/dashes', () => {
      expect(normalizeVinLast6('  12-3 456 ')).toBe('123456');
    });

    it('acepta 6 caracteres alfanuméricos sin I, O, Q', () => {
      for (const v of ['123456', 'ABCDEF', 'A1B2C3', '9Z8Y7X']) {
        expect(isValidVinLast6(v)).toBe(true);
      }
    });

    it('rechaza longitud distinta de 6', () => {
      for (const v of ['12345', '1234567', '']) {
        expect(isValidVinLast6(v)).toBe(false);
      }
    });

    it('rechaza I, O y Q', () => {
      for (const v of ['123I56', '123O56', '123Q56']) {
        expect(isValidVinLast6(v)).toBe(false);
      }
    });

    it('rechaza símbolos', () => {
      expect(isValidVinLast6('12345*')).toBe(false);
    });
  });

  describe('effectiveVinLast6', () => {
    it('prefiere el sufijo guardado', () => {
      expect(effectiveVinLast6('123abc', '8AJHA9CD0P999999')).toBe('123ABC');
    });

    it('cae al sufijo del VIN completo (legacy)', () => {
      expect(effectiveVinLast6(null, '8AJHA9CD0P1234567')).toBe('234567');
    });

    it('null cuando no hay sufijo ni VIN', () => {
      expect(effectiveVinLast6(null, null)).toBeNull();
      expect(effectiveVinLast6('', '')).toBeNull();
    });
  });
});
