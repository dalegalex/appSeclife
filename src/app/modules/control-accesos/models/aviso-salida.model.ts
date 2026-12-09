export interface AvisoSalidaHistoria {
  version: number; accion: string; registrado: string; fecha: string; nota: string; estatus: string; actor: string;
}
export interface AvisoSalida {
  idaviso: number; idmatricula: number; alumno: string; fecha: string; nota: string;
  estatus: 'ENVIADO' | 'LEIDO' | 'CANCELADO'; version: number; editable: boolean;
  registradoPor: string; fechaAlta: string; fechaMod: string; fechaLectura?: string; leidoPor?: string;
  historial: AvisoSalidaHistoria[];
}
export interface AvisosSalidaConsulta {
  hoy: string; desde: string; hasta: string; total: number; avisos: AvisoSalida[];
}
export interface AvisoSalidaRequest { fecha?: string; nota?: string; alumnos?: number[]; version?: number; }
