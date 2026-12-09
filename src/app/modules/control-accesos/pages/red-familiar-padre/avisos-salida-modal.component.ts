import { ChangeDetectorRef, Component, DestroyRef, Input, OnInit, inject, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { IonicModule, ModalController, AlertController } from '@ionic/angular';
import { firstValueFrom } from 'rxjs';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RedFamiliarService } from '../../services/red-familiar.service';
import { AvisoSalida, AvisosSalidaConsulta } from '../../models/aviso-salida.model';

@Component({
 selector: 'app-avisos-salida-modal', standalone: true, imports: [IonicModule, ReactiveFormsModule],
 templateUrl: './avisos-salida-modal.component.html',
 styles: [`main{padding:16px;max-width:720px;margin:auto}header,.actions{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap}h2{font-size:18px;margin:0}h3{font-size:16px}p,summary,h3{overflow-wrap:anywhere;white-space:pre-wrap}.meta{color:var(--ion-color-medium-shade);font-size:13px}.error{color:var(--ion-color-danger)}article{padding:16px 0;border-bottom:1px solid var(--ion-color-light-shade)}fieldset{border:0;padding:0;min-width:0}form{margin:16px 0;padding:12px 0;border-block:1px solid var(--ion-color-light-shade)}.filters{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:16px}.filters ion-button{grid-column:1/-1}.history{padding-left:12px;border-left:2px solid var(--ion-color-medium)}.note{white-space:pre-wrap}ion-button{letter-spacing:0}details{margin-top:12px}ion-item{--padding-start:0}`]
})
export class AvisosSalidaModalComponent implements OnInit {
 @Input() idfamilia!: number;
 @Input() alumnos: {idmatricula: number; alumno: string}[] = [];
 private readonly api = inject(RedFamiliarService);
 private readonly modal = inject(ModalController);
 private readonly alert = inject(AlertController);
 private readonly destroy = inject(DestroyRef);
 private readonly cd = inject(ChangeDetectorRef);
 readonly busy = signal(false); readonly error = signal(''); readonly success = signal('');
 readonly data = signal<AvisosSalidaConsulta|null>(null);
 readonly editing = signal<AvisoSalida|null>(null); readonly formVisible = signal(false);
 readonly selected = signal<ReadonlySet<number>>(new Set());
 readonly form = new FormGroup({fecha: new FormControl('', {nonNullable:true,validators:[Validators.required]}),
   nota: new FormControl('', {nonNullable:true,validators:[Validators.required,Validators.maxLength(1000)]})});
 readonly desde = new FormControl('', {nonNullable:true}); readonly hasta = new FormControl('', {nonNullable:true});
 constructor(){
  this.form.valueChanges.pipe(takeUntilDestroyed(this.destroy)).subscribe(()=>queueMicrotask(()=>this.refresh()));
 }
 private iniciado=false;
 ngOnInit(): void { this.iniciar(); }
 ionViewWillEnter(): void { this.iniciar();this.refresh(); }
 private iniciar():void { if(!this.iniciado){this.iniciado=true;void this.cargar();} }
 private refresh(): void { if (!this.destroy.destroyed) this.cd.detectChanges(); }
 async cargar(more = false): Promise<void> {
  if (this.busy()) return;
  this.busy.set(true); this.error.set('');
  try {
   const previous = this.data();
   const r = await firstValueFrom(this.api.consultarAvisosSalida(this.idfamilia,this.desde.value,this.hasta.value,
     more ? previous?.avisos.length ?? 0 : 0).pipe(takeUntilDestroyed(this.destroy)));
   if (!Array.isArray(r.avisos) || !r.hoy) throw new Error('Respuesta de avisos no valida.');
   if(more && previous && (r.total!==previous.total || r.avisos.some(a=>previous.avisos.some(p=>p.idaviso===a.idaviso))))
    throw new Error('La consulta cambio. Actualiza los avisos.');
   this.data.set({...r,avisos:more?[...(previous?.avisos??[]),...r.avisos]:r.avisos});
   this.desde.setValue(r.desde);this.hasta.setValue(r.hasta);
  } catch(e:any) {
   if(e.status===403){
    this.data.set(null);this.formVisible.set(false);
    this.error.set('Tu cuenta no tiene acceso a los avisos de esta familia. Solicita al Colegio revisar tu perfil y tus permisos de administrador de la red.');
   }else if(e.status===401){
    this.data.set(null);this.formVisible.set(false);this.error.set('Tu sesion vencio. Inicia sesion nuevamente.');
   }else{
    this.error.set(e.error?.message || (typeof e.status==='number' ? 'No fue posible consultar los avisos. Intenta nuevamente.' : e.message) || 'No fue posible consultar los avisos.');
   }
  }
  finally {this.busy.set(false);this.refresh();}
 }
 nuevo(): void {
  this.editing.set(null);this.selected.set(new Set());this.form.reset({fecha:this.data()?.hoy??'',nota:''});
  this.formVisible.set(true);this.success.set('');this.refresh();
 }
 ocultarFormulario():void {this.formVisible.set(false);this.refresh();}
 editar(a:AvisoSalida): void {
  if(!a.editable || a.estatus!=='ENVIADO' || this.busy())return;
  this.editing.set(a);this.selected.set(new Set([a.idmatricula]));this.form.setValue({fecha:a.fecha,nota:a.nota});this.formVisible.set(true);this.refresh();
 }
 seleccionar(id:number, checked:boolean): void {
  const next=new Set(this.selected());if(checked)next.add(id);else next.delete(id);this.selected.set(next);this.refresh();
 }
 todos(checked:boolean): void {this.selected.set(new Set(checked?this.alumnos.map(a=>a.idmatricula):[]));this.refresh();}
 async guardar(): Promise<void> {
  if(this.busy() || this.form.invalid || !this.selected().size)return;
  const edited=this.editing(); if(edited && (!edited.editable || edited.estatus!=='ENVIADO'))return;
  const form=this.form.getRawValue();if(!form.nota.trim())return;
  this.busy.set(true);this.error.set('');this.success.set('');
  let saved=false;
  try {
   await firstValueFrom(this.api.guardarAvisoSalida(this.idfamilia,
    {...form,nota:form.nota.trim(),alumnos:edited?undefined:[...this.selected()],version:edited?.version},edited?.idaviso)
    .pipe(takeUntilDestroyed(this.destroy)));
   this.formVisible.set(false);this.editing.set(null);this.success.set('Aviso enviado al Colegio.');
   this.desde.setValue(form.fecha);this.hasta.setValue(form.fecha);
   saved=true;
  } catch(e:any) {this.error.set(e.error?.message || 'No fue posible guardar el aviso.');if(e.status===409)this.formVisible.set(false);}
  finally {this.busy.set(false);this.refresh();}
  if(saved && !this.destroy.destroyed)await this.cargar();
 }
 async cancelar(a:AvisoSalida): Promise<void> {
  if(this.busy() || !a.editable || a.estatus!=='ENVIADO')return;
  const confirm=await this.alert.create({header:'Cancelar aviso',message:'El aviso dejara de estar vigente. Se conservara su historial.',
   buttons:[{text:'Volver',role:'cancel'},{text:'Cancelar aviso',role:'confirm'}]});
  await confirm.present();if((await confirm.onDidDismiss()).role!=='confirm')return;
  if(this.busy())return;this.busy.set(true);this.error.set('');
  try {
   const r=await firstValueFrom(this.api.cancelarAvisoSalida(this.idfamilia,a.idaviso,a.version).pipe(takeUntilDestroyed(this.destroy)));
   this.data.update(d=>d?{...d,avisos:d.avisos.map(x=>x.idaviso===a.idaviso?r.avisos[0]:x)}:d);
   this.formVisible.set(false);this.success.set('Aviso cancelado.');
  } catch(e:any){this.error.set(e.error?.message || 'No fue posible cancelar el aviso.');}
  finally{this.busy.set(false);this.refresh();}
 }
 estado(a:AvisoSalida):string{return a.estatus==='LEIDO'?'Leido por el Colegio':a.estatus==='CANCELADO'?'Cancelado':'Enviado';}
 fechaTexto(v?:string):string{return v?.replace('T',' ').slice(0,19) || '--';}
 cerrar():void{if(!this.busy())void this.modal.dismiss();}
}
