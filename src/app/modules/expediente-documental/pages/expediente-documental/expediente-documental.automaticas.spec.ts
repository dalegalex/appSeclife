import { AlertController } from '@ionic/angular';
import { of, Subject, throwError } from 'rxjs';
import { ExpedienteDocumentalPage } from './expediente-documental.page';

describe('Piloto automatico al abrir expediente', () => {
  let page: ExpedienteDocumentalPage, service: any, toast: any;
  beforeEach(() => {
    service=jasmine.createSpyObj('service',['preparacionCatalogo','procesarAutomaticas','contexto','representaciones','documentos']);
    service.preparacionCatalogo.and.returnValue(of({codeNumber:200,result:{asignacionAutomatica:false}}));
    service.procesarAutomaticas.and.returnValue(of({codeNumber:200,result:{habilitado:true,creadas:1,pendientes:[]}}));
    service.contexto.and.returnValue(of({result:{familias:[],alumnos:[],familiares:[],calidades:[]}}));
    service.representaciones.and.returnValue(of({result:[]}));
    service.documentos.and.returnValue(of({result:[{idasignacion:42}]}));
    toast=jasmine.createSpyObj('toast',['create']);toast.create.and.resolveTo({present:async()=>undefined});
    page=new ExpedienteDocumentalPage(service,toast,{} as AlertController);
  });
  it('no solicita creacion para familias fuera del piloto',async()=>{
    await page.load();expect(service.procesarAutomaticas).not.toHaveBeenCalled();expect(page.documents.length).toBe(1);
  });
  it('espera creacion antes de consultar documentos',async()=>{
    service.preparacionCatalogo.and.returnValue(of({result:{asignacionAutomatica:true}}));
    const pending=new Subject<any>();service.procesarAutomaticas.and.returnValue(pending);
    const work=page.load();await Promise.resolve();expect(service.documentos).not.toHaveBeenCalled();
    pending.next({codeNumber:200,result:{habilitado:true,creadas:1}});pending.complete();await work;
    expect(service.documentos).toHaveBeenCalledTimes(1);expect(page.documents.length).toBe(1);
  });
  it('un fallo no oculta documentos existentes ni afirma que no hubo escrituras',async()=>{
    service.preparacionCatalogo.and.returnValue(of({result:{asignacionAutomatica:true}}));
    service.procesarAutomaticas.and.returnValue(throwError(()=>new Error('timeout')));
    await page.load();expect(page.documents.length).toBe(1);expect(toast.create).toHaveBeenCalled();
    expect(JSON.stringify(toast.create.calls.allArgs())).not.toContain('no se crearon');
  });
  it('no inicia dos cargas simultaneas',async()=>{
    const pending=new Subject<any>();service.preparacionCatalogo.and.returnValue(pending);
    const first=page.load();await page.load();expect(service.preparacionCatalogo).toHaveBeenCalledTimes(1);
    pending.next({result:{asignacionAutomatica:false}});pending.complete();await first;
  });
});
