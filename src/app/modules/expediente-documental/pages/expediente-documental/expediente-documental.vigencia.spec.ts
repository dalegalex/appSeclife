import { ExpedienteDocumentalPage } from './expediente-documental.page';

describe('Representacion legal: fechas de calendario', () => {
  const format = (value?: string | null, empty?: string) =>
    ExpedienteDocumentalPage.prototype.formatValidityDate(value, empty);

  it('muestra la fecha SQL sin hora', () => {
    expect(format('2026-11-20')).toBe('20/nov/2026');
  });

  it('conserva el dia ante serializaciones con zona horaria', () => {
    for (const suffix of ['T00:00:00', 'T00:00:00Z', 'T00:00:00+14:00', 'T00:00:00-06:00']) {
      expect(format(`2026-11-20${suffix}`)).toBe('20/nov/2026');
    }
  });

  it('distingue inicio ausente de fin sin limite', () => {
    expect(format(null)).toBe('Sin fecha registrada');
    expect(format(null, 'Sin fecha de término')).toBe('Sin fecha de término');
    expect(format('', 'Sin fecha de término')).toBe('Sin fecha de término');
  });

  it('muestra la fecha final registrada', () => {
    expect(format('2027-07-31', 'Sin fecha de término')).toBe('31/jul/2027');
  });

  it('valida fechas y anios bisiestos sin normalizarlas a otro dia', () => {
    expect(format('2028-02-29')).toBe('29/feb/2028');
    for (const value of ['2026-02-29', '2026-04-31', '2026-13-01', '2026-00-01', '2026-01-00', 'invalid']) {
      expect(format(value)).toBe('Fecha no válida');
    }
  });
});
