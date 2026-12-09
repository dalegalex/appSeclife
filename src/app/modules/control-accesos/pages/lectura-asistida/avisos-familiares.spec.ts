import { TestBed, ComponentFixture } from '@angular/core/testing';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { IonicModule } from '@ionic/angular';
import { EMPTY, of, throwError } from 'rxjs';
import { LecturaAsistidaPage } from './lectura-asistida.page';
import { LecturaAsistidaService } from '../../services/lectura-asistida.service';
import { CarruselService } from '../../services/carrusel.service';
import { AuthService } from '../../../../core/auth/auth.service';

describe('Lectura asistida: avisos familiares',()=>{
 let fixture:ComponentFixture<LecturaAsistidaPage>,page:LecturaAsistidaPage,api:any;
 const response=(conAviso=true)=>({tipoLectura:'ALUMNO',sentido:'SALIDA',fecha:'2026-12-08',alumnos:[{
  idmatricula:1,alumno:'ALUMNO DE PRUEBA',disponible:false,puedeRecoger:false,
  avisosFamiliares:conAviso?[{idaviso:91,idmatricula:1,fecha:'2026-12-08',nota:'Circuito norte <img src=x>',estatus:'ENVIADO',version:1,registradoPor:'FAMILIAR DE PRUEBA'}]:[]}]});
 beforeEach(async()=>{
  api={resolverLectura:jasmine.createSpy().and.returnValue(of(response()))};
  await TestBed.configureTestingModule({declarations:[LecturaAsistidaPage],imports:[CommonModule,FormsModule,IonicModule.forRoot()],providers:[
   {provide:LecturaAsistidaService,useValue:api},{provide:CarruselService,useValue:{cierre$:EMPTY}},
   {provide:AuthService,useValue:{getCurrentUser:()=>({idorg:1011,idperfil:1}),canExecuteAppRoute:()=>true,getCurrentProfileId:()=>1}}
  ]}).compileComponents();
  fixture=TestBed.createComponent(LecturaAsistidaPage);page=fixture.componentInstance;page.sentido='SALIDA';page.codigo='QR-NFC-PRUEBA';
  spyOn<any>(page,'showToast').and.resolveTo();
 });
 afterEach(()=>fixture.destroy());
 it('shows text, author, date and state without enabling pickup or interpreting HTML',async()=>{
  await page.resolver();fixture.detectChanges();const notice=fixture.nativeElement.querySelector('.family-departure-notice');
  expect(notice.textContent).toContain('Circuito norte <img src=x>');expect(notice.textContent).toContain('FAMILIAR DE PRUEBA');expect(notice.textContent).toContain('2026-12-08');expect(notice.textContent).toContain('Enviado');
  expect(notice.querySelector('img')).toBeNull();expect(page.alumnos[0].disponible).toBeFalse();expect(page.seleccion.size).toBe(0);
 });
 it('clears the previous notice for the next credential without a notice',async()=>{
  await page.resolver();api.resolverLectura.and.returnValue(of(response(false)));page.codigo='SEGUNDA';await page.resolver();fixture.detectChanges();
  expect(fixture.nativeElement.querySelector('.family-departure-notice')).toBeNull();
 });
 it('clears notices when the next reading fails',async()=>{
  await page.resolver();api.resolverLectura.and.returnValue(throwError(()=>({status:500})));await page.resolver();fixture.detectChanges();
  expect(page.lectura).toBeNull();expect(fixture.nativeElement.querySelector('.family-departure-notice')).toBeNull();
 });
 it('renders already-read notices without changing their status',async()=>{
  const r=response();r.alumnos[0].avisosFamiliares[0].estatus='LEIDO';api.resolverLectura.and.returnValue(of(r));await page.resolver();fixture.detectChanges();
  expect(fixture.nativeElement.querySelector('.family-departure-notice').textContent).toContain('Leido por el Colegio');
  expect(page.alumnos[0].avisosFamiliares![0].version).toBe(1);
 });
});
