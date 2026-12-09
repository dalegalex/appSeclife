import { TestBed } from '@angular/core/testing';
import { ModalController, AlertController } from '@ionic/angular';
import { of, throwError } from 'rxjs';
import { AvisosSalidaModalComponent } from './avisos-salida-modal.component';
import { RedFamiliarService } from '../../services/red-familiar.service';
import { AvisoSalida, AvisosSalidaConsulta } from '../../models/aviso-salida.model';

describe('Avisos de salida familiares',()=>{
 let api:any,c:AvisosSalidaModalComponent;
 const aviso=():AvisoSalida=>({idaviso:10,idmatricula:1,alumno:'Alumno',fecha:'2026-12-08',nota:'Circuito norte',estatus:'ENVIADO',version:2,editable:true,registradoPor:'Familiar',fechaAlta:'2026-12-07',fechaMod:'2026-12-07',historial:[]});
 const response=(avisos=[aviso()]):AvisosSalidaConsulta=>({hoy:'2026-12-07',desde:'2026-12-08',hasta:'2026-12-08',total:avisos.length,avisos});
 beforeEach(async()=>{
  api=jasmine.createSpyObj('RedFamiliarService',['consultarAvisosSalida','guardarAvisoSalida','cancelarAvisoSalida']);
  api.consultarAvisosSalida.and.returnValue(of(response()));api.guardarAvisoSalida.and.returnValue(of(response()));
  await TestBed.configureTestingModule({imports:[AvisosSalidaModalComponent],providers:[{provide:RedFamiliarService,useValue:api},{provide:ModalController,useValue:{dismiss:jasmine.createSpy()}},{provide:AlertController,useValue:{create:jasmine.createSpy()}}]})
   .overrideComponent(AvisosSalidaModalComponent,{set:{template:'',imports:[]}}).compileComponents();
  c=TestBed.createComponent(AvisosSalidaModalComponent).componentInstance;c.idfamilia=100;c.alumnos=[{idmatricula:1,alumno:'Uno'},{idmatricula:2,alumno:'Dos'}];c.data.set(response());
 });
 it('clears cached data and explains forbidden access without exposing the API URL',async()=>{
  api.consultarAvisosSalida.and.returnValue(throwError(()=>({status:403,message:'Http failure response for https://example.invalid/familias/1978: 403 Forbidden'})));
  c.formVisible.set(true);await c.cargar();expect(c.data()).toBeNull();expect(c.formVisible()).toBeFalse();
  expect(c.error()).toContain('Tu cuenta no tiene acceso');expect(c.error()).not.toContain('https://');
 });
 it('distinguishes an expired session from no notices',async()=>{
  api.consultarAvisosSalida.and.returnValue(throwError(()=>({status:401})));
  await c.cargar();expect(c.data()).toBeNull();expect(c.error()).toContain('Inicia sesion');
 });
 it('loads once when Ionic opens the controller-created modal',async()=>{
  c.ionViewWillEnter();c.ngOnInit();await Promise.resolve();
  expect(api.consultarAvisosSalida).toHaveBeenCalledTimes(1);expect(c.data()!.avisos.length).toBe(1);
 });
 it('requires children and sends an explicit selection without organization or authorization',async()=>{
  c.nuevo();c.form.setValue({fecha:'2026-12-08',nota:'  Circuito norte  '});await c.guardar();expect(api.guardarAvisoSalida).not.toHaveBeenCalled();
  c.todos(true);await c.guardar();expect(api.guardarAvisoSalida).toHaveBeenCalledWith(100,{fecha:'2026-12-08',nota:'Circuito norte',alumnos:[1,2],version:undefined},undefined);
  expect(api.consultarAvisosSalida).toHaveBeenCalledWith(100,'2026-12-08','2026-12-08',0);expect(c.formVisible()).toBeFalse();
 });
 it('edits only the selected notice using its original version',async()=>{
  c.editar(aviso());c.form.controls.nota.setValue('Nueva nota');await c.guardar();
  expect(api.guardarAvisoSalida).toHaveBeenCalledWith(100,{fecha:'2026-12-08',nota:'Nueva nota',alumnos:undefined,version:2},10);
 });
 it('never offers edit or cancellation of a read notice',async()=>{
  const a={...aviso(),estatus:'LEIDO' as const,editable:false};c.editar(a);await c.cancelar(a);
  expect(c.formVisible()).toBeFalse();expect(api.cancelarAvisoSalida).not.toHaveBeenCalled();expect(TestBed.inject(AlertController).create).not.toHaveBeenCalled();
 });
 it('does not show success if the school read the notice while the form was open',async()=>{
  c.editar(aviso());api.guardarAvisoSalida.and.returnValue(throwError(()=>({status:409,error:{message:'El Colegio ya leyo el aviso.'}})));
  await c.guardar();expect(c.error()).toContain('ya leyo');expect(c.success()).toBe('');expect(c.formVisible()).toBeFalse();
 });
 it('does not replace the full same-day list with the one-item mutation response',async()=>{
  api.consultarAvisosSalida.and.returnValue(of(response([aviso(),{...aviso(),idaviso:11,idmatricula:2}])));
  c.editar(aviso());await c.guardar();expect(c.data()!.total).toBe(2);expect(c.data()!.avisos.length).toBe(2);
 });
});
