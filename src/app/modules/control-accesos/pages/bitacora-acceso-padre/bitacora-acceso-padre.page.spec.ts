import { BitacoraAccesoPadrePage } from './bitacora-acceso-padre.page';
import { RedFamiliarRow } from '../../models/red-familiar.model';

describe('Bitacora: alumnos de familia nucleo', () => {
  const opciones = (rows: RedFamiliarRow[]) =>
    BitacoraAccesoPadrePage.prototype['buildAlumnoOptions'](rows);

  it('incluye Mauricio y excluye Victoria compartida', () => {
    expect(opciones([
      { idmatricula: 4952, alumno: 'MAURICIO', tipoRelacion: 'FAMILIA_NUCLEO' },
      { idmatricula: 5198, alumno: 'VICTORIA', tipoRelacion: 'FAMILIAR_COMPARTIDO_PERMANENTE' },
    ]).map(x => x.idmatricula)).toEqual([4952]);
  });

  it('rechaza tipos desconocidos, provisionales y brigadas', () => {
    expect(opciones([null, undefined, '', 'BRIGADA', 'FAMILIAR_COMPARTIDO_PROVISIONAL'].map(tipoRelacion =>
      ({ idmatricula: 1, alumno: 'PRUEBA', tipoRelacion })))).toEqual([]);
  });

  it('deduplica solo despues de validar la relacion', () => {
    expect(opciones([
      { idmatricula: 1, alumno: 'A', tipoRelacion: 'BRIGADA' },
      { idmatricula: 1, alumno: 'A', tipoRelacion: 'FAMILIA_NUCLEO' },
      { idmatricula: 1, alumno: 'A', tipoRelacion: 'FAMILIA_NUCLEO' },
    ]).length).toBe(1);
  });
});
