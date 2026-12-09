import { ChangeDetectorRef, Component, OnInit, OnDestroy, Optional, signal } from '@angular/core';
import { Capacitor } from '@capacitor/core';
import { Directory, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import QRCode from 'qrcode';
import { firstValueFrom, Subscription } from 'rxjs';
import { BrigadaSemanalModalComponent } from './brigada-semanal-modal.component';
import { AvisosSalidaModalComponent } from './avisos-salida-modal.component';
import { ActionSheetController, AlertController, ModalController, ToastController } from '@ionic/angular';
import { FotoFamiliarModalComponent } from './foto-familiar-modal.component';
import { AuthService } from '../../../../core/auth/auth.service';
import {
  AlumnoCompartido,
  CredencialFamiliar,
  AlumnoFamiliar,
  AplicarCodigoCompartirResponse,
  AutoFamiliar,
  CodigoCompartir,
  CodigoCompartirFamiliar,
  GenerarPaseInvitadoExternoRequest,
  GuardarAlumnoAutorizacionRequest,
  GuardarAutoFamiliarRequest,
  GuardarInvitadoExternoProvisionalRequest,
  GuardarMiembroFamiliarRequest,
  MiembroFamiliar,
  ModoCompartirAlumno,
  RedFamiliarCatalogo,
  RedFamiliarCatalogos,
  RedFamiliarRow,
} from '../../models/red-familiar.model';
import { RedFamiliarService } from '../../services/red-familiar.service';

type RedFamiliarTab = 'alumnos' | 'familiares' | 'autos';

@Component({
  selector: 'app-red-familiar-padre',
  templateUrl: './red-familiar-padre.page.html',
  styleUrls: ['./red-familiar-padre.page.scss'],
  standalone: false,
})
export class RedFamiliarPadrePage implements OnInit, OnDestroy {
  private abriendoAvisosSalida = false;
  async abrirAvisosSalida(): Promise<void> {
    if (!this.puedeAdministrarRed || !this.idfamilia || this.abriendoAvisosSalida) return;
    this.abriendoAvisosSalida = true;
    try {
      const modal = await this.modalController.create({component: AvisosSalidaModalComponent,
        componentProps: {idfamilia:this.idfamilia,alumnos:this.alumnosNucleoParaCodigo()}});
      await modal.present();await modal.onDidDismiss();
    } finally {this.abriendoAvisosSalida = false;}
  }
  readonly brigadasVisibles = signal(false);
  readonly alumnosConBrigada = signal<ReadonlySet<number>>(new Set());
  private consultaBrigadas?: Subscription;
  private abriendoBrigada = false;

  cargarDisponibilidadBrigadas(): void {
    this.alumnosConBrigada.set(new Set());
    this.consultaBrigadas?.unsubscribe(); this.brigadasVisibles.set(false);
    if (!this.idfamilia || !this.puedeAdministrarRed) return;
    this.consultaBrigadas = this.redFamiliarService.consultarBrigadasSemanales(this.idfamilia).subscribe({
      next: result => {
        this.alumnosConBrigada.set(new Set(result.visible === true
          ? (result.alumnos ?? []).map(a => a.idmatricula).filter(id => Number.isInteger(id) && id > 0) : []));
        this.brigadasVisibles.set(result.visible === true); this.changeDetector?.detectChanges();
      },
      error: () => { this.alumnosConBrigada.set(new Set()); this.brigadasVisibles.set(false); this.changeDetector?.detectChanges(); },
    });
  }
  puedeConsultarBrigada(alumno: AlumnoFamiliar): boolean {
    return this.brigadasVisibles() && this.puedeAdministrarRed && this.esAlumnoNucleo(alumno)
      && this.alumnosConBrigada().has(alumno.idmatricula);
  }
  async verBrigada(alumno: AlumnoFamiliar): Promise<void> {
    if (this.abriendoBrigada || !this.puedeConsultarBrigada(alumno)) return;
    this.abriendoBrigada = true;
    try {
      const modal = await this.modalController.create({ component: BrigadaSemanalModalComponent,
        componentProps: { idfamilia: this.idfamilia, idmatricula: alumno.idmatricula, alumno: alumno.alumno } });
      await modal.present(); await modal.onDidDismiss();
    } finally { this.abriendoBrigada = false; }
  }
  ngOnDestroy(): void { this.consultaBrigadas?.unsubscribe(); this.brigadasVisibles.set(false); this.alumnosConBrigada.set(new Set()); }
  activeTab: RedFamiliarTab = 'alumnos';
  loading = false;
  savingMiembro = false;
  savingAuto = false;
  savingAlumno = false;
  savingTag = false;
  savingExterno = false;
  generatingExternalPass = false;
  showMiembroForm = false;
  showAutoForm = false;
  showAlumnoForm = false;
  showExternoForm = false;
  showCodigoForm = false;
  externalPassMember: MiembroFamiliar | null = null;
  sharing = false;
  applyingCode = false;
  loadingCodigos = false;
  rows: RedFamiliarRow[] = [];
  catalogos: RedFamiliarCatalogos = {};
  codigosEmitidos: CodigoCompartir[] = [];
  codigoGenerado: CodigoCompartir | null = null;
  codigoConsultado: CodigoCompartir | null = null;
  codigoAplicado: AplicarCodigoCompartirResponse | null = null;
  codigoCapturado = signal('');
  selectedAlumnos = new Set<number>();
  selectedCodigoAlumnos = new Set<number>();
  notaCodigoProvisional = '';
  editingMiembro: MiembroFamiliar | null = null;
  readonly fotosEnProceso = signal<Set<number>>(new Set());
  readonly credenciales = signal<CredencialFamiliar[]>([]);
  readonly credencialEnProceso = signal<number | null>(null);

  get puedeAdministrarRed(): boolean {
    const usuario = this.authService.getCurrentUser()?.idusrbt;
    return this.rows.some(row => (row.miembros ?? []).some(m => m.idusrbt === usuario
      && m.sitactivo !== false && !m.esExterno && !m.sitMiembroSilencioso
      && (m.esMaster === true || m.puedeAdministrar === true)));
  }

  get administracionBloqueadaPorTag(): boolean {
    const usuario = this.authService.getCurrentUser()?.idusrbt;
    return !this.rows.some(row => (row.miembros ?? []).some(m => m.idusrbt === usuario
      && m.sitactivo !== false && !m.esExterno && !m.sitMiembroSilencioso
      && !!m.idtag && (m.idsittag === 2 || m.idsittag === 3) && m.sitbloqueo === false));
  }

  private validarAdministracion(): boolean {
    if (this.puedeAdministrarRed && !this.administracionBloqueadaPorTag) return true;
    void this.showToast('Sus permisos de administrador se encuentran bloqueados, favor de comunicarse con su Colegio.', 'warning');
    return false;
  }

  credencialMiembro(miembro: MiembroFamiliar): CredencialFamiliar | undefined {
    return this.puedeAdministrarRed && !this.esMiembroExterno(miembro)
      ? this.credenciales().find(c => c.idfamiliamiembro === miembro.idfamiliamiembro) : undefined;
  }

  get puedeAgregarAlumno(): boolean {
    return !this.loading && this.puedeAdministrarRed
      && this.rows.some(row => row.idfamilia === this.idfamilia && row.permitirAgregarAlumnosNucleoApp === true);
  }

  puedeQuitarAlumno(alumno: AlumnoFamiliar): boolean {
    return !this.loading && this.puedeAdministrarRed && this.esAlumnoNucleo(alumno)
      && this.rows.some(row => row.idfamilia === this.idfamilia && row.permitirQuitarAlumnosNucleoApp === true);
  }

  async cargarCredenciales(): Promise<void> {
    this.credenciales.set([]);
    if (!this.idfamilia || !this.puedeAdministrarRed) return;
    try {
      this.credenciales.set(await firstValueFrom(this.redFamiliarService.consultarCredenciales(this.idorg, this.idfamilia)));
    } catch {
      // Fail closed when the credential endpoint is not available during rollout.
      this.credenciales.set([]);
    }
  }

  async opcionesCredencial(miembro: MiembroFamiliar): Promise<void> {
    if (!this.validarAdministracion()) return;
    if (this.credencialEnProceso() !== null || this.fotosEnProceso().has(miembro.idfamiliamiembro)) return;
    const credencial = this.credencialMiembro(miembro);
    if (!credencial) return;
    const buttons = [];
    if (credencial.activa) buttons.push({ text: 'Compartir credencial digital', icon: 'share-social-outline', handler: () => { void this.compartirCredencial(miembro); } });
    if (credencial.puedeRegenerar) buttons.push({ text: 'Regenerar codigo virtual', icon: 'refresh-outline', handler: () => { void this.regenerarCredencial(miembro); } });
    const sheet = await this.actionSheetController.create({ header: miembro.familiar, buttons: [...buttons, { text: 'Cancelar', role: 'cancel' }] });
    await sheet.present();
  }

  async compartirCredencial(miembro: MiembroFamiliar): Promise<void> {
    if (!this.validarAdministracion()) return;
    if (!this.idfamilia || !this.credencialMiembro(miembro)?.activa || this.credencialEnProceso() !== null) return;
    this.credencialEnProceso.set(miembro.idfamiliamiembro);
    try {
      const credencial = await firstValueFrom(this.redFamiliarService.consultarCredencialCompartir(this.idorg, this.idfamilia, miembro.idfamiliamiembro));
      const image = await this.crearImagenCredencial(credencial);
      if (Capacitor.isNativePlatform()) {
        const cachePath = `credencial-virtual-${Date.now()}.png`;
        // Receivers can read the URI after the share dialog closes; retain recent files.
        const cached = await Filesystem.readdir({ path: '', directory: Directory.Cache }).catch(() => ({ files: [] }));
        await Promise.all(cached.files.filter(file => /^credencial-virtual-\d+\.png$/.test(file.name)
          && Number(file.name.slice(19, -4)) < Date.now() - 86400000)
          .map(file => Filesystem.deleteFile({ path: file.name, directory: Directory.Cache }).catch(() => undefined)));
        const file = await Filesystem.writeFile({ path: cachePath, data: image.split(',')[1], directory: Directory.Cache });
        await Share.share({ title: 'Credencial digital', files: [file.uri], dialogTitle: 'Compartir credencial digital' });
      } else {
        const blob = await (await fetch(image)).blob();
        const file = new File([blob], 'credencial-virtual.png', { type: 'image/png' });
        if (navigator.canShare?.({ files: [file] })) {
          await navigator.share({ title: 'Credencial digital', files: [file] });
        } else {
          const link = document.createElement('a');
          link.href = image; link.download = 'credencial-virtual.png'; link.click();
          await this.showToast('Credencial descargada para compartir.', 'success');
        }
      }
    } catch (error) {
      if (!this.shareWasCanceled(error)) await this.showToast(this.errorMessage(error, 'No fue posible compartir la credencial.'), 'danger');
    } finally {
      this.credencialEnProceso.set(null);
    }
  }

  async crearImagenCredencial(credencial: CredencialFamiliar): Promise<string> {
    if (!credencial.codigo || !credencial.activa) throw new Error('Credencial no disponible.');
    if (![credencial.organizacion, credencial.nombreFamilia, credencial.cicloEscolar].every(value => value?.trim())) {
      throw new Error('Faltan datos de organizacion, familia o ciclo escolar para compartir la credencial.');
    }
    const qr = await this.loadImage(await QRCode.toDataURL(credencial.codigo, { width: 560, margin: 4, errorCorrectionLevel: 'M' }));
    const canvas = document.createElement('canvas');
    canvas.width = 720;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('No fue posible generar la imagen.');
    // Measure every text block before sizing the canvas; long names must not crop the QR or footer.
    const blocks = [
      { text: credencial.organizacion, size: 28 },
      { text: credencial.nombreCompleto, size: 30 },
      { text: `Familia: ${credencial.nombreFamilia}`, size: 24 },
      { text: `Ciclo escolar: ${credencial.cicloEscolar}`, size: 24 },
    ].map(block => {
      ctx.font = `${block.size}px Arial`;
      const words = block.text.split(/\s+/).flatMap(word => {
        const parts: string[] = [];
        let part = '';
        for (const char of word) {
          if (part && ctx.measureText(part + char).width > 640) { parts.push(part); part = ''; }
          part += char;
        }
        if (part) parts.push(part);
        return parts;
      });
      const lines = this.wrapCanvasText(ctx, words.join(' '), 640);
      return { ...block, lines, height: lines.length * (block.size + 10) };
    });
    const qrTop = 110 + blocks[0].height;
    canvas.height = qrTop + 600 + blocks.slice(1).reduce((height, block) => height + block.height + 16, 0) + 30;
    ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = '#111111'; ctx.textAlign = 'center'; ctx.font = 'bold 32px Arial';
    ctx.fillText('CREDENCIAL DIGITAL', 360, 65);
    const drawBlock = (block: typeof blocks[number], top: number): void => {
      ctx.font = `${block.size}px Arial`;
      block.lines.forEach((line, index) => ctx.fillText(line, 360, top + index * (block.size + 10)));
    };
    drawBlock(blocks[0], 110);
    ctx.drawImage(qr, 80, qrTop, 560, 560);
    let top = qrTop + 600;
    for (const block of blocks.slice(1)) { drawBlock(block, top); top += block.height + 16; }
    return canvas.toDataURL('image/png');
  }

  async regenerarCredencial(miembro: MiembroFamiliar): Promise<void> {
    if (!this.validarAdministracion()) return;
    if (!this.idfamilia || !this.credencialMiembro(miembro)?.puedeRegenerar || this.credencialEnProceso() !== null) return;
    const alert = await this.alertController.create({
      header: 'Regenerar codigo virtual',
      message: 'El QR anterior dejara de funcionar, incluidas las imagenes que hayas compartido. Deberas compartir la nueva credencial.',
      buttons: [{ text: 'Cancelar', role: 'cancel' }, { text: 'Regenerar', role: 'confirm' }]
    });
    await alert.present();
    if ((await alert.onDidDismiss()).role !== 'confirm' || this.credencialEnProceso() !== null) return;
    this.credencialEnProceso.set(miembro.idfamiliamiembro);
    try {
      const result = await firstValueFrom(this.redFamiliarService.regenerarCredencial(this.idorg, this.idfamilia!, miembro.idfamiliamiembro, miembro.codigo ?? ''));
      this.upsertMiembroLocal({ ...miembro, codigo: result.codigo });
      await this.cargarCredenciales();
      await this.showToast('Codigo regenerado. El QR anterior ya no es valido.', 'success');
    } catch (error) {
      await this.showToast(this.errorMessage(error, 'No fue posible regenerar el codigo.'), 'danger');
    } finally { this.credencialEnProceso.set(null); }
  }

  miembroForm: GuardarMiembroFamiliarRequest = this.createMiembroForm();
  autoForm: GuardarAutoFamiliarRequest = this.createAutoForm();
  alumnoForm: GuardarAlumnoAutorizacionRequest = this.createAlumnoForm();
  externoForm: GuardarInvitadoExternoProvisionalRequest = this.createExternoForm();
  externoPassForm = {
    fecha: this.defaultShareDate(),
    maxUsos: 1,
    comentarios: '',
  };
  codigoForm = signal({
    modo: 'PERMANENTE' as ModoCompartirAlumno,
    vigenciaFin: this.defaultStudentShareDate(),
    maxUsos: 1,
    comentarios: '',
  });

  constructor(
    private readonly redFamiliarService: RedFamiliarService,
    private readonly toastController: ToastController,
    private readonly actionSheetController: ActionSheetController,
    private readonly alertController: AlertController,
    private readonly authService: AuthService,
    private readonly modalController: ModalController,
    @Optional() private readonly changeDetector?: ChangeDetectorRef
  ) {}

  ngOnInit(): void {
    this.cargar();
  }

  ionViewWillEnter(): void {
    if (this.rows.length > 0) {
      this.cargar();
    }
  }

  get idorg(): number {
    return this.authService.getCurrentUser()?.idorg ?? 0;
  }

  get idfamilia(): number | null {
    return this.rows.find((row) => !!row.idfamilia)?.idfamilia
      ?? this.familiares.find((miembro) => !!miembro.idfamilia)?.idfamilia
      ?? this.autos.find((auto) => !!auto.idfamilia)?.idfamilia
      ?? null;
  }

  get nombreFamilia(): string {
    return this.rows.find((row) => !!row.nombreFamilia)?.nombreFamilia || 'Red familiar';
  }

  get alumnos(): AlumnoFamiliar[] {
    const map = new Map<number, AlumnoFamiliar>();

    for (const row of this.rows) {
      if (!row.idmatricula || row.idmatricula <= 0 || !row.alumno) {
        continue;
      }

      const alumno: AlumnoFamiliar = {
        idalumnoautorizacion: row.idalumnoautorizacion ?? 0,
        idmatricula: row.idmatricula,
        matricula: row.matricula,
        curp: row.curp,
        gradoGrupo: row.gradoGrupo,
        alumno: row.alumno,
        tipoRelacion: row.tipoRelacion,
        tipoRelacionDescripcion: row.tipoRelacionDescripcion,
        puedeRecoger: row.puedeRecoger,
        puedeVerAcademico: row.puedeVerAcademico,
        requiereValidacionDocumento: row.requiereValidacionDocumento,
        fechaInicio: row.fechaInicio,
        fechaFin: row.fechaFin,
        compartidos: row.compartidos ?? [],
      };

      const existing = map.get(row.idmatricula);
      const isNucleo = (alumno.tipoRelacion ?? '').toUpperCase() === 'FAMILIA_NUCLEO';
      const existingIsNucleo = (existing?.tipoRelacion ?? '').toUpperCase() === 'FAMILIA_NUCLEO';

      if (!existing || (isNucleo && !existingIsNucleo)) {
        map.set(row.idmatricula, alumno);
      }
    }

    return Array.from(map.values()).sort((a, b) => {
      const rankA = this.esAlumnoNucleo(a) ? 0 : 1;
      const rankB = this.esAlumnoNucleo(b) ? 0 : 1;

      if (rankA !== rankB) {
        return rankA - rankB;
      }

      return (a.idalumnoautorizacion || 0) - (b.idalumnoautorizacion || 0);
    });
  }

  get familiares(): MiembroFamiliar[] {
    const miembros = this.rows.flatMap((row) => row.miembros ?? []);
    const map = new Map<number, MiembroFamiliar>();

    for (const miembro of miembros) {
      if (!miembro.idfamiliamiembro || miembro.sitMiembroSilencioso || miembro.sitactivo === false) {
        continue;
      }

      map.set(miembro.idfamiliamiembro, miembro);
    }

    return Array.from(map.values()).sort((a, b) => {
      const rank = (miembro: MiembroFamiliar): number => {
        if (!this.esMiembroExterno(miembro)) {
          return 0;
        }

        return this.esInvitadoProvisional(miembro) ? 1 : 2;
      };
      const rankDifference = rank(a) - rank(b);

      return rankDifference !== 0
        ? rankDifference
        : a.familiar.localeCompare(b.familiar, 'es', { sensitivity: 'base' });
    });
  }

  get autos(): AutoFamiliar[] {
    const autos = this.rows.flatMap((row) => row.autos ?? []);
    const map = new Map<number, AutoFamiliar>();

    for (const auto of autos) {
      if (!auto.idautofamiliar) {
        continue;
      }

      map.set(auto.idautofamiliar, auto);
    }

    return Array.from(map.values()).sort((a, b) => (a.placas ?? '').localeCompare(b.placas ?? ''));
  }

  get codigosEmitidosActivos(): CodigoCompartir[] {
    return this.codigosEmitidos.filter((codigo) => this.codigoEstaVigente(codigo));
  }

  get codigosEmitidosAlumnosActivos(): CodigoCompartir[] {
    return this.codigosEmitidosActivos.filter((codigo) => !this.codigoEsFamiliar(codigo));
  }

  get codigosEmitidosFamiliaresActivos(): CodigoCompartir[] {
    return this.codigosEmitidosActivos.filter((codigo) => this.codigoEsFamiliar(codigo));
  }

  get parentescos(): RedFamiliarCatalogo[] {
    return this.catalogos.parentescos ?? [];
  }

  get puedeGuardarMiembro(): boolean {
    if (this.miembroFormDatosBloqueados()) {
      return !!this.idfamilia && !!this.editingMiembro?.idfamiliamiembro;
    }

    return !!this.miembroForm.nombre.trim() && !!this.miembroForm.apellidos.trim() && !!this.idfamilia;
  }

  get puedeGuardarExterno(): boolean {
    return !!this.externoForm.nombre.trim() && !!this.externoForm.apellidos.trim() && !!this.idfamilia;
  }

  get puedeGenerarPaseExterno(): boolean {
    return !!this.idfamilia
      && !!this.externalPassMember?.idfamiliamiembro
      && !!this.externoPassForm.fecha
      && this.selectedAlumnos.size > 0;
  }

  get puedeGuardarAuto(): boolean {
    return !!this.autoForm.placas.trim() && !!this.idfamilia;
  }

  get masterMiembro(): MiembroFamiliar | null {
    return this.familiares.find((miembro) => miembro.esMaster) ?? this.familiares[0] ?? null;
  }

  get puedeGuardarAlumno(): boolean {
    return this.puedeAgregarAlumno && !!this.alumnoForm.alumnoReferencia?.trim() && !!this.idfamilia && !!this.masterMiembro?.idfamiliamiembro;
  }

  cargar(event?: { target?: { complete?: () => void } }): void {
    this.loading = true;

    if (!this.parentescos.length) {
      this.redFamiliarService.consultarCatalogos().subscribe({
        next: (catalogos) => {
          this.catalogos = catalogos;
        },
        error: () => undefined,
      });
    }

    this.recargarRed({
      complete: () => event?.target?.complete?.(),
      onError: async (error) => {
        await this.showToast(this.errorMessage(error, 'No fue posible consultar la red familiar.'), 'danger');
      },
    });
  }

  private recargarRed(options?: { complete?: () => void; onError?: (error: unknown) => void | Promise<void> }): void {
    this.alumnosConBrigada.set(new Set());
    this.consultaBrigadas?.unsubscribe(); this.brigadasVisibles.set(false);
    this.loading = true;
    this.redFamiliarService.consultarMiRed(this.idorg).subscribe({
      next: (rows) => {
        this.rows = rows;
        void this.cargarCredenciales();
        this.cargarDisponibilidadBrigadas();
        this.loading = false;
        if (!this.puedeAgregarAlumno) this.showAlumnoForm = false;
        this.changeDetector?.detectChanges();
        this.cargarCodigosEmitidos();
        options?.complete?.();
      },
      error: async (error) => {
        this.rows = this.rows.map(row => ({ ...row, permitirAgregarAlumnosNucleoApp: false, permitirQuitarAlumnosNucleoApp: false }));
        this.showAlumnoForm = false;
        this.loading = false;
        this.changeDetector?.detectChanges();
        options?.complete?.();
        await options?.onError?.(error);
      },
    });
  }

  cambiarTab(tab: RedFamiliarTab): void {
    this.activeTab = tab;
    this.showMiembroForm = false;
    this.showAutoForm = false;
    this.showAlumnoForm = false;
    this.showCodigoForm = false;
    this.showExternoForm = false;
    this.externalPassMember = null;
    this.changeDetector?.detectChanges();
  }

  toggleAlumnoForm(): void {
    if (!this.validarAdministracion()) return;
    if (!this.puedeAgregarAlumno) return;
    this.showAlumnoForm = !this.showAlumnoForm;
    this.showMiembroForm = false;
    this.showAutoForm = false;
    this.showCodigoForm = false;
    if (this.showAlumnoForm) {
      this.alumnoForm = this.createAlumnoForm();
    }
    this.changeDetector?.detectChanges();
  }

  toggleMiembroForm(): void {
    if (!this.validarAdministracion()) return;
    this.showMiembroForm = !this.showMiembroForm;
    this.showAutoForm = false;
    this.showAlumnoForm = false;
    this.showExternoForm = false;
    this.externalPassMember = null;
    if (this.showMiembroForm) {
      this.editingMiembro = null;
      this.miembroForm = this.createMiembroForm();
    }
    this.changeDetector?.detectChanges();
  }

  toggleExternoForm(): void {
    if (!this.validarAdministracion()) return;
    this.showExternoForm = !this.showExternoForm;
    this.showMiembroForm = false;
    this.showAutoForm = false;
    this.showAlumnoForm = false;
    this.showCodigoForm = false;
    this.externalPassMember = null;
    if (this.showExternoForm) {
      this.externoForm = this.createExternoForm();
    }
    this.changeDetector?.detectChanges();
  }

  editarMiembro(miembro: MiembroFamiliar): void {
    if (!this.validarAdministracion()) return;
    if (this.esMiembroExterno(miembro)) {
      void this.showToast('Los familiares externos solo pueden eliminarse de tu red.', 'warning');
      return;
    }

    this.editingMiembro = miembro;
    this.showMiembroForm = true;
    this.showAutoForm = false;
    this.showCodigoForm = false;
    this.miembroForm = {
      idorg: this.idorg,
      idusrbtMiembro: miembro.idusrbt ?? null,
      nombre: this.toUpper(miembro.nombre || this.firstName(miembro.familiar)),
      apellidos: this.toUpper(miembro.apellidos || this.lastName(miembro.familiar)),
      cel: miembro.cel ?? '',
      emailContacto: miembro.emailContacto ?? '',
      foto: miembro.foto ?? null,
      idparentesco: miembro.idparentesco ?? 10,
      puedeRecoger: miembro.puedeRecoger ?? true,
      puedeAdministrar: miembro.puedeAdministrar ?? false,
      sitMiembroSilencioso: miembro.sitMiembroSilencioso ?? false,
    };
    this.changeDetector?.detectChanges();
  }

  toggleCodigoForm(): void {
    if (!this.validarAdministracion()) return;
    this.showCodigoForm = !this.showCodigoForm;
    this.showMiembroForm = false;
    this.showAutoForm = false;
    this.showAlumnoForm = false;
    this.codigoGenerado = null;
    this.codigoForm.set({
      modo: 'PERMANENTE',
      vigenciaFin: this.defaultStudentShareDate(),
      maxUsos: 1,
      comentarios: '',
    });
    this.selectedAlumnos = new Set(
      this.alumnos
        .filter((alumno) => this.puedeCompartirAlumno(alumno))
        .map((alumno) => alumno.idmatricula)
    );
    this.changeDetector?.detectChanges();
  }

  toggleAutoForm(): void {
    if (!this.validarAdministracion()) return;
    this.showAutoForm = !this.showAutoForm;
    this.showMiembroForm = false;
    this.showAlumnoForm = false;
    this.showExternoForm = false;
    this.externalPassMember = null;
    if (this.showAutoForm) {
      this.autoForm = this.createAutoForm();
    }
    this.changeDetector?.detectChanges();
  }

  guardarAlumno(): void {
    if (!this.validarAdministracion()) return;
    if (!this.puedeAgregarAlumno) return;
    const idfamilia = this.idfamilia;
    const master = this.masterMiembro;
    const alumnoLookup = this.resolveAlumnoLookup(this.alumnoForm.alumnoReferencia);

    if (!idfamilia || !master?.idfamiliamiembro || !this.puedeGuardarAlumno) {
      return;
    }

    if (!alumnoLookup.matricula && !alumnoLookup.curp) {
      void this.showToast('Captura la matricula o CURP del alumno.', 'warning');
      return;
    }

    this.savingAlumno = true;
    this.redFamiliarService.crearAlumnoAutorizacion(idfamilia, {
      ...this.alumnoForm,
      idorg: this.idorg,
      idfamiliamiembro: master.idfamiliamiembro,
      idtiporelacionalumnousr: this.familiaNucleoRelacionId(),
      idparentesco: 10,
      matricula: alumnoLookup.matricula,
      curp: alumnoLookup.curp,
      puedeRecoger: true,
      puedeVerAcademico: false,
      requiereValidacionDocumento: false,
      estatus: 'ACTIVA',
      origen: 'APP_PADRE',
    }).subscribe({
      next: async () => {
        this.savingAlumno = false;
        this.showAlumnoForm = false;
        this.alumnoForm = this.createAlumnoForm();
        await this.showToast('Alumno agregado correctamente.', 'success');
        this.loading = true;
        this.recargarRed({
          onError: async (error) => {
            await this.showToast(this.errorMessage(error, 'No fue posible refrescar la red familiar.'), 'danger');
          },
        });
      },
      error: async (error) => {
        this.savingAlumno = false;
        await this.showToast(this.errorMessage(error, 'No fue posible agregar el alumno.'), 'danger');
      },
    });
  }

  guardarMiembro(): void {
    if (!this.validarAdministracion()) return;
    const idfamilia = this.idfamilia;

    if (!idfamilia || !this.puedeGuardarMiembro) {
      return;
    }

    this.savingMiembro = true;
    const request = this.buildGuardarMiembroRequest();

    const request$ = this.editingMiembro
      ? this.redFamiliarService.actualizarMiembro(idfamilia, this.editingMiembro.idfamiliamiembro, request)
      : this.redFamiliarService.crearMiembro(idfamilia, request);
    const wasEditing = !!this.editingMiembro;

    request$.subscribe({
      next: async (miembro) => {
        this.savingMiembro = false;
        this.showMiembroForm = false;
        if (miembro) {
          this.upsertMiembroLocal(miembro);
        }
        this.editingMiembro = null;
        await this.showToast(wasEditing ? 'Familiar actualizado correctamente.' : 'Familiar guardado correctamente.', 'success');
      },
      error: async (error) => {
        this.savingMiembro = false;
        await this.showToast(this.errorMessage(error, 'No fue posible guardar el familiar.'), 'danger');
      },
    });
  }

  guardarExternoProvisional(): void {
    if (!this.validarAdministracion()) return;
    const idfamilia = this.idfamilia;

    if (!idfamilia || !this.puedeGuardarExterno) {
      return;
    }

    this.savingExterno = true;
    const request: GuardarInvitadoExternoProvisionalRequest = {
      ...this.externoForm,
      idorg: this.idorg,
      nombre: this.toUpper(this.externoForm.nombre),
      apellidos: this.toUpper(this.externoForm.apellidos),
      cel: this.externoForm.cel?.trim() || null,
      emailContacto: this.externoForm.emailContacto?.trim() || null,
      observaciones: this.externoForm.observaciones?.trim() || null,
      idparentesco: this.externoForm.idparentesco ?? 10,
    };

    this.redFamiliarService.crearInvitadoExternoProvisional(idfamilia, request).subscribe({
      next: async (miembro) => {
        this.savingExterno = false;
        this.showExternoForm = false;
        this.externoForm = this.createExternoForm();
        if (miembro) {
          this.upsertMiembroLocal(miembro);
        }
        await this.showToast('Persona temporal registrada.', 'success');
      },
      error: async (error) => {
        this.savingExterno = false;
        await this.showToast(this.errorMessage(error, 'No fue posible guardar la persona externa.'), 'danger');
      },
    });
  }

  async abrirPaseExterno(miembro: MiembroFamiliar): Promise<void> {
    if (!this.validarAdministracion()) return;
    if (!this.esInvitadoProvisional(miembro)) {
      await this.showToast('Solo los externos provisionales pueden generar este pase.', 'warning');
      return;
    }

    const paseActivo = this.paseActivoExterno(miembro);
    if (paseActivo) {
      await this.compartirCodigo(paseActivo);
      return;
    }

    this.externalPassMember = miembro;
    this.showMiembroForm = false;
    this.showExternoForm = false;
    this.showAutoForm = false;
    this.showAlumnoForm = false;
    this.showCodigoForm = false;
    this.codigoGenerado = null;
    setTimeout(() => document.querySelector('.pass-generator-form')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 80);
    void this.showToast('Selecciona alumnos y fecha para generar el pase QR.', 'success');
    this.externoPassForm = {
      fecha: '',
      maxUsos: 1,
      comentarios: '',
    };
    this.selectedAlumnos = new Set(
      this.alumnos
        .filter((alumno) => this.puedeCompartirAlumno(alumno))
        .map((alumno) => alumno.idmatricula)
    );
  }

  async cancelarPaseExterno(miembro: MiembroFamiliar): Promise<void> {
    if (!this.validarAdministracion()) return;
    const pase = this.paseActivoExterno(miembro);
    if (!pase) {
      await this.showToast('No hay pase QR activo para cancelar.', 'warning');
      return;
    }

    await this.cancelarCodigoEmitido(pase);
  }

  async cancelarCodigoEmitido(codigo: CodigoCompartir): Promise<void> {
    if (!this.validarAdministracion()) return;
    const idfamilia = this.idfamilia;
    if (!idfamilia) {
      await this.showToast('No se encontro la familia activa.', 'warning');
      return;
    }

    const confirmed = await this.confirmar(
      'Cancelar codigo',
      `El codigo ${codigo.codigo} dejara de ser valido para su lectura. Esta accion no elimina al familiar ni sus datos.`
    );

    if (!confirmed) {
      return;
    }

    this.redFamiliarService.cancelarCodigoCompartir(codigo.codigo, this.idorg, idfamilia).subscribe({
      next: async () => {
        this.codigosEmitidos = this.codigosEmitidos.filter((item) => item.codigo !== codigo.codigo && item.idcodigocompartir !== codigo.idcodigocompartir);
        this.codigoGenerado = this.codigoGenerado?.codigo === codigo.codigo ? null : this.codigoGenerado;
        this.externalPassMember = null;
        this.selectedAlumnos = new Set<number>();
        this.cargarCodigosEmitidos();
        await this.showToast('Codigo cancelado correctamente.', 'success');
      },
      error: async (error) => {
        await this.showToast(this.errorMessage(error, 'No fue posible cancelar el codigo.'), 'danger');
      },
    });
  }
  generarPaseExterno(): void {
    if (!this.validarAdministracion()) return;
    const idfamilia = this.idfamilia;
    const miembro = this.externalPassMember;
    const alumnos = Array.from(this.selectedAlumnos).map((idmatricula) => ({ idmatricula }));

    if (!idfamilia || !miembro?.idfamiliamiembro || !this.puedeGenerarPaseExterno) {
      return;
    }

    this.generatingExternalPass = true;
    const request: GenerarPaseInvitadoExternoRequest = {
      idorg: this.idorg,
      fecha: this.externoPassForm.fecha,
      vigenciaFin: this.endOfDayIso(this.externoPassForm.fecha),
      maxUsos: 1,
      comentarios: this.externoPassForm.comentarios?.trim() || `Pase externo provisional para ${miembro.familiar}.`,
      alumnos,
    };

    this.redFamiliarService.generarPaseInvitadoExterno(idfamilia, miembro.idfamiliamiembro, request).subscribe({
      next: async (codigo) => {
        this.generatingExternalPass = false;
        this.codigoGenerado = codigo;
        this.externalPassMember = null;
        this.cargarCodigosEmitidos();
        await this.showToast('Pase externo generado correctamente.', 'success');
        await this.compartirCodigo(codigo);
      },
      error: async (error) => {
        this.generatingExternalPass = false;
        await this.showToast(this.errorMessage(error, 'No fue posible generar el pase externo.'), 'danger');
      },
    });
  }

  guardarAuto(): void {
    if (!this.validarAdministracion()) return;
    const idfamilia = this.idfamilia;

    if (!idfamilia || !this.puedeGuardarAuto) {
      return;
    }

    this.savingAuto = true;
    const request: GuardarAutoFamiliarRequest = {
      ...this.autoForm,
      idorg: this.idorg,
      placas: this.toUpper(this.autoForm.placas),
      marca: this.toUpper(this.autoForm.marca),
      modelo: this.toUpper(this.autoForm.modelo),
      color: this.toUpper(this.autoForm.color),
      observaciones: this.autoForm.observaciones?.trim() || null,
    };

    this.redFamiliarService.crearAuto(idfamilia, request).subscribe({
      next: async (auto) => {
        this.savingAuto = false;
        this.showAutoForm = false;
        if (auto) {
          this.upsertAutoLocal(auto);
        }
        await this.showToast('Auto agregado correctamente.', 'success');
      },
      error: async (error) => {
        this.savingAuto = false;
        await this.showToast(this.errorMessage(error, 'No fue posible agregar el auto.'), 'danger');
      },
    });
  }

  async cambiarBloqueoMiembro(miembro: MiembroFamiliar): Promise<void> {
    if (!this.validarAdministracion()) return;
    if (!this.puedeBloquearTag(miembro) || !miembro.idtag) {
      await this.showToast('Este familiar no tiene TAG administrable desde tu red.', 'warning');
      return;
    }

    const bloquear = !miembro.sitbloqueo;
    const confirmed = await this.confirmar(
      bloquear ? 'Bloquear TAG' : 'Desbloquear TAG',
      bloquear
        ? `${miembro.familiar} seguira en tu red familiar, pero no podra recoger alumnos con su TAG.`
        : `${miembro.familiar} podra volver a usar su TAG segun la situacion asignada por el Colegio.`,
      bloquear ? 'Bloquear' : 'Desbloquear'
    );

    if (!confirmed) {
      return;
    }

    this.savingTag = true;
    this.redFamiliarService.actualizarBloqueoTag(miembro.idtag, this.idorg, bloquear, miembro.idsittag).subscribe({
      next: async () => {
        this.savingTag = false;
        this.upsertMiembroLocal({ ...miembro, sitbloqueo: bloquear });
        this.recargarRed();
        await this.showToast(bloquear ? 'TAG bloqueada.' : 'TAG desbloqueada.', 'success');
      },
      error: async (error) => {
        this.savingTag = false;
        await this.showToast(this.errorMessage(error, 'No fue posible actualizar el bloqueo de la TAG.'), 'danger');
      },
    });
  }
  async eliminarMiembro(miembro: MiembroFamiliar): Promise<void> {
    if (!this.validarAdministracion()) return;
    if (miembro.esMaster) {
      await this.showToast('El miembro master no puede eliminarse desde la app.', 'warning');
      return;
    }

    const mensaje = this.esMiembroExterno(miembro)
      ? `Se quitara a ${miembro.familiar} solo de tu red familiar. Su familia de origen se mantiene activa.`
      : `Se quitara a ${miembro.familiar} de la red familiar.`;
    const confirmed = await this.confirmar('Eliminar familiar', mensaje);

    if (!confirmed) {
      return;
    }

    this.redFamiliarService.cambiarEstadoMiembro(miembro.idfamiliamiembro, this.idorg, false).subscribe({
      next: async () => {
        this.removeMiembroLocal(miembro.idfamiliamiembro);
        this.removeCodigosDeMiembroLocal(miembro.idfamiliamiembro);
        await this.showToast('Familiar eliminado de la red familiar.', 'success');
      },
      error: async (error) => this.showToast(this.errorMessage(error, 'No fue posible eliminar el familiar.'), 'danger'),
    });
  }

  async eliminarAuto(auto: AutoFamiliar): Promise<void> {
    if (!this.validarAdministracion()) return;
    const confirmed = await this.confirmar('Eliminar auto', `Se quitara el auto ${auto.placas || ''} del parque vehicular.`);

    if (!confirmed) {
      return;
    }

    this.redFamiliarService.cambiarEstadoAuto(auto.idautofamiliar, this.idorg, false).subscribe({
      next: async () => {
        this.removeAutoLocal(auto.idautofamiliar);
        await this.showToast('Auto eliminado del parque vehicular.', 'success');
      },
      error: async (error) => this.showToast(this.errorMessage(error, 'No fue posible eliminar el auto.'), 'danger'),
    });
  }

  async eliminarAlumno(alumno: AlumnoFamiliar): Promise<void> {
    if (!this.validarAdministracion()) return;
    if (!this.puedeQuitarAlumno(alumno)) return;
    const confirmed = await this.confirmar(
      'Quitar de mi familia',
      `Esta accion quitara a ${alumno.alumno} de tu familia nucleo y revocara sus permisos asociados, incluidos los temporales y los compartidos con otras familias.`
    );

    if (!confirmed || !this.puedeQuitarAlumno(alumno)) {
      return;
    }

    this.redFamiliarService.cambiarEstadoAlumno(alumno.idalumnoautorizacion, this.idorg, false).subscribe({
      next: async () => {
        this.recargarRed({
          onError: async () => this.showToast('La baja se realizo, pero no fue posible actualizar la red. Vuelve a consultar.', 'warning'),
        });
        await this.showToast('Alumno eliminado de la red familiar.', 'success');
      },
      error: async (error) => this.showToast(this.errorMessage(error, 'No fue posible eliminar el alumno.'), 'danger'),
    });
  }

  async retirarAlumnoCompartido(alumno: AlumnoFamiliar): Promise<void> {
    if (!this.validarAdministracion()) return;
    const idfamilia = this.idfamilia;
    const idfamiliamiembroDestino = this.authService.getCurrentUser()?.idfamiliamiembro ?? null;

    if (!idfamilia) {
      await this.showToast('No fue posible resolver la familia destino.', 'danger');
      return;
    }

    if (!idfamiliamiembroDestino || idfamiliamiembroDestino <= 0) {
      await this.showToast('No fue posible identificar tu membresia en la familia destino.', 'danger');
      return;
    }

    const confirmed = await this.confirmar(
      'Quitar de mi red',
      `Se retirara a ${alumno.alumno} de tu alcance o de la red que administras, segun tus permisos. La familia de origen no se modifica.`
    );

    if (!confirmed) {
      return;
    }

    this.redFamiliarService.retirarAlumnoCompartido(
      alumno.idmatricula,
      this.idorg,
      idfamilia,
      idfamiliamiembroDestino
    ).subscribe({
      next: async (resultado) => {
        this.loading = true;
        this.recargarRed({
          onError: async (error) => {
            await this.showToast(this.errorMessage(error, 'El retiro se guardo, pero no fue posible refrescar la red familiar.'), 'warning');
          },
        });
        const alcance = resultado.aplicaRedCompleta ? 'de la red familiar administrada' : 'de tu alcance familiar';
        await this.showToast(`Alumno retirado ${alcance}.`, 'success');
      },
      error: async (error) => this.showToast(
        this.errorMessage(error, 'No fue posible retirar el alumno compartido.'),
        'danger'
      ),
    });
  }

  alumnoSeleccionado(idmatricula: number): boolean {
    return this.selectedAlumnos.has(idmatricula);
  }

  toggleAlumnoCompartir(idmatricula: number, checked: boolean | null | undefined): void {
    if (checked === true) {
      this.selectedAlumnos.add(idmatricula);
      return;
    }

    this.selectedAlumnos.delete(idmatricula);
  }

  cambiarModoCompartir(value: string | number | null | undefined): void {
    if (value !== 'PERMANENTE' && value !== 'PROVISIONAL') {
      return;
    }

    this.codigoForm.update((form) => ({ ...form, modo: value, maxUsos: value === 'PROVISIONAL' ? 1 : form.maxUsos }));
    this.codigoGenerado = null;
  }

  actualizarCodigoFecha(value: string | number | null | undefined): void {
    this.codigoForm.update((form) => ({ ...form, vigenciaFin: String(value || '') }));
  }

  actualizarCodigoUsos(value: string | number | null | undefined): void {
    this.codigoForm.update((form) => ({ ...form, maxUsos: form.modo === 'PROVISIONAL' ? 1 : Math.max(1, Number(value) || 1) }));
  }

  actualizarCodigoComentarios(value: string | null | undefined): void {
    this.codigoForm.update((form) => ({ ...form, comentarios: value || '' }));
  }

  fechaCompartirTitulo(): string {
    return this.codigoForm().modo === 'PERMANENTE' ? 'Codigo valido hasta' : 'Dia autorizado';
  }

  fechaCompartirFormateada(): string {
    const date = this.parseLocalDate(this.codigoForm().vigenciaFin);
    if (!date) {
      return 'Selecciona una fecha';
    }

    const weekdays = ['domingo', 'lunes', 'martes', 'miercoles', 'jueves', 'viernes', 'sabado'];
    const months = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
    const day = String(date.getDate()).padStart(2, '0');

    return `${weekdays[date.getDay()]}, ${day}/${months[date.getMonth()]}/${date.getFullYear()}`;
  }

  fechaCompartirRelativa(): string {
    const days = this.shareDateDifference();
    const permanent = this.codigoForm().modo === 'PERMANENTE';
    if (days === null) {
      return 'Fecha requerida';
    }
    if (days < 0) {
      return 'La fecha ya vencio';
    }
    if (days === 0) {
      return permanent ? 'El codigo vence hoy' : 'Valido hoy';
    }
    if (days === 1) {
      return permanent ? 'El codigo vence manana' : 'Valido manana';
    }

    return permanent ? `El codigo vence dentro de ${days} dias` : `Valido dentro de ${days} dias`;
  }

  fechaCompartirEstado(): 'today' | 'future' | 'past' {
    const days = this.shareDateDifference();
    if (days === null || days < 0) {
      return 'past';
    }

    return days === 0 ? 'today' : 'future';
  }

  puedeCompartirAlumno(alumno: AlumnoFamiliar): boolean {
    return this.esAlumnoNucleo(alumno);
  }

  esAlumnoNucleo(alumno: AlumnoFamiliar): boolean {
    return (alumno.tipoRelacion ?? '').toUpperCase() === 'FAMILIA_NUCLEO';
  }

  esAlumnoCompartidoExterno(alumno: AlumnoFamiliar): boolean {
    const tipoRelacion = (alumno.tipoRelacion ?? '').toUpperCase();
    return tipoRelacion === 'FAMILIAR_COMPARTIDO_PERMANENTE'
      || tipoRelacion === 'BRIGADA_EVENTO'
      || tipoRelacion === 'COMPARTIDO'
      || tipoRelacion === 'BRIGADA';
  }

  alumnoRelacionLabel(alumno: AlumnoFamiliar): string {
    const tipoRelacion = (alumno.tipoRelacion ?? '').toUpperCase();

    if (tipoRelacion === 'FAMILIAR_COMPARTIDO_PERMANENTE' || tipoRelacion === 'COMPARTIDO') {
      return 'Alumno compartido (PERMANENTE)';
    }

    if (tipoRelacion === 'BRIGADA_EVENTO' || tipoRelacion === 'BRIGADA') {
      return 'Alumno compartido (PROVISIONAL)';
    }

    if (tipoRelacion === 'FAMILIA_NUCLEO') {
      return 'Alumno de familia nucleo';
    }

    return alumno.tipoRelacionDescripcion || alumno.tipoRelacion || 'Relacion familiar';
  }

  alumnoRelacionColor(alumno: AlumnoFamiliar): 'primary' | 'tertiary' | 'medium' {
    if (this.esAlumnoNucleo(alumno)) {
      return 'primary';
    }

    if (this.esAlumnoCompartidoExterno(alumno)) {
      return 'tertiary';
    }

    return 'medium';
  }

  tieneCompartido(alumno: AlumnoFamiliar, tipo: 'PROVISIONAL' | 'PERMANENTE'): boolean {
    return (alumno.compartidos ?? []).some((compartido) => this.esTipoCompartido(compartido, tipo));
  }

  compartidosAlumno(alumno: AlumnoFamiliar): AlumnoCompartido[] {
    return alumno.compartidos ?? [];
  }

  resumenCompartido(alumno: AlumnoFamiliar): string {
    const compartidos = this.compartidosAlumno(alumno);
    const familias = new Set(
      compartidos.map((item) => item.idfamiliaDestino ?? item.familiaDestino ?? item.idalumnoautorizacion)
    ).size;
    const familiaLabel = familias === 1 ? 'familia' : 'familias';
    const personaLabel = compartidos.length === 1 ? 'persona' : 'personas';

    return `Compartido con ${familias} ${familiaLabel} - ${compartidos.length} ${personaLabel}`;
  }

  compartidoLabel(compartido: AlumnoCompartido): string {
    return this.esTipoCompartido(compartido, 'PERMANENTE') ? 'Permanente' : 'Provisional';
  }

  generarCodigo(): void {
    if (!this.validarAdministracion()) return;
    const idfamilia = this.idfamilia;
    const alumnos = Array.from(this.selectedAlumnos).map((idmatricula) => ({ idmatricula }));
    const form = this.codigoForm();

    if (!idfamilia) {
      void this.showToast('No fue posible resolver la familia para generar el codigo.', 'warning');
      return;
    }

    if (alumnos.length === 0) {
      void this.showToast('Selecciona al menos un alumno para compartir.', 'warning');
      return;
    }

    if (this.fechaCompartirEstado() === 'past') {
      void this.showToast('Selecciona una fecha valida a partir de hoy.', 'warning');
      return;
    }

    this.sharing = true;
    this.redFamiliarService.generarCodigoCompartir({
      idorg: this.idorg,
      idfamilia,
      tipoCompartir: form.modo === 'PERMANENTE' ? 'FAMILIAR_EXISTENTE' : 'BRIGADA',
      fecha: form.modo === 'PROVISIONAL' ? form.vigenciaFin : null,
      vigenciaFin: this.endOfDayIso(form.vigenciaFin),
      maxUsos: form.modo === 'PROVISIONAL' ? 1 : Math.max(1, Number(form.maxUsos) || 1),
      comentarios: form.comentarios?.trim() || null,
      alumnos,
    }).subscribe({
      next: async (codigo) => {
        this.sharing = false;
        this.showCodigoForm = false;
        this.codigoGenerado = null;
        this.selectedAlumnos.clear();
        this.codigoForm.set({
          modo: 'PERMANENTE',
          vigenciaFin: this.defaultStudentShareDate(),
          maxUsos: 1,
          comentarios: '',
        });
        this.codigosEmitidos = [
          codigo,
          ...this.codigosEmitidos.filter((item) => item.codigo !== codigo.codigo),
        ];
        this.cargarCodigosEmitidos(codigo);
        await this.showToast('Codigo generado correctamente.', 'success');
      },
      error: async (error) => {
        this.sharing = false;
        await this.showToast(this.errorMessage(error, 'No fue posible generar el codigo.'), 'danger');
      },
    });
  }

  async abrirCompartirFamiliar(miembro: MiembroFamiliar): Promise<void> {
    if (!this.validarAdministracion()) return;
    if (this.esMiembroExterno(miembro)) {
      await this.showToast('Solo puedes compartir familiares de tu nucleo familiar.', 'warning');
      return;
    }

    if (miembro.sitactivo === false) {
      await this.showToast('El familiar debe estar activo para compartirse.', 'warning');
      return;
    }

    const alert = await this.alertController.create({
      header: 'Compartir familiar',
      message: `Generar codigo para que otra familia agregue a ${miembro.familiar}.`,
      inputs: [
        {
          name: 'fecha',
          type: 'date',
          value: this.defaultShareDate(),
        },
        {
          name: 'maxUsos',
          type: 'number',
          min: 1,
          value: 1,
          placeholder: 'Usos disponibles',
        },
      ],
      buttons: [
        {
          text: 'Cancelar',
          role: 'cancel',
        },
        {
          text: 'Provisional',
          handler: (data) => {
            this.generarCodigoFamiliar(miembro, 'PROVISIONAL', data?.fecha, data?.maxUsos);
          },
        },
        {
          text: 'Permanente',
          handler: (data) => {
            this.generarCodigoFamiliar(miembro, 'PERMANENTE', data?.fecha, data?.maxUsos);
          },
        },
      ],
    });

    await alert.present();
  }

  private generarCodigoFamiliar(
    miembro: MiembroFamiliar,
    modo: ModoCompartirAlumno,
    fechaValue?: string,
    maxUsosValue?: number | string
  ): void {
    const idfamilia = this.idfamilia;
    const fecha = fechaValue || this.defaultShareDate();

    if (!idfamilia) {
      void this.showToast('No fue posible resolver la familia para generar el codigo.', 'warning');
      return;
    }

    this.sharing = true;
    this.codigoGenerado = null;

    this.redFamiliarService.generarCodigoCompartir({
      idorg: this.idorg,
      idfamilia,
      idfamiliamiembro: miembro.idfamiliamiembro,
      tipoCompartir: modo === 'PERMANENTE' ? 'FAMILIAR_EXISTENTE' : 'INVITADO_EXTERNO',
      fecha: modo === 'PROVISIONAL' ? fecha : null,
      vigenciaFin: this.endOfDayIso(fecha),
      maxUsos: modo === 'PROVISIONAL' ? 1 : Math.max(1, Number(maxUsosValue) || 1),
      comentarios: `Codigo para compartir familiar ${miembro.familiar}.`,
    }).subscribe({
      next: async (codigo) => {
        this.sharing = false;
        this.codigoGenerado = codigo;
        this.codigosEmitidos = [
          codigo,
          ...this.codigosEmitidos.filter((item) => item.codigo !== codigo.codigo),
        ];
        this.cargarCodigosEmitidos(codigo);
        await this.showToast('Codigo de familiar generado correctamente.', 'success');
        await this.compartirCodigo(codigo);
        this.scrollToIssuedCode(codigo);
      },
      error: async (error) => {
        this.sharing = false;
        await this.showToast(this.errorMessage(error, 'No fue posible generar el codigo del familiar.'), 'danger');
      },
    });
  }

  actualizarCodigoCapturado(value: string | number | null | undefined): void {
    this.codigoCapturado.set(String(value || '').replace(/\D/g, '').slice(0, 6));
  }

  consultarCodigo(): void {
    const codigo = this.codigoCapturado().trim();

    if (!codigo) {
      void this.showToast('Captura el codigo de autorizacion.', 'warning');
      return;
    }

    this.applyingCode = true;
    this.codigoConsultado = null;
    this.codigoAplicado = null;

    this.redFamiliarService.consultarCodigoCompartir(codigo, this.idorg, this.idfamilia).subscribe({
      next: (codigoInfo) => {
        this.applyingCode = false;
        this.codigoConsultado = codigoInfo;
        this.selectedCodigoAlumnos = this.esCodigoFamiliarProvisional(codigoInfo)
          ? new Set(this.alumnos.filter((alumno) => this.esAlumnoNucleo(alumno)).map((alumno) => alumno.idmatricula))
          : new Set<number>();
        this.notaCodigoProvisional = '';
        this.codigoCapturado.set('');
      },
      error: async (error) => {
        this.applyingCode = false;
        this.selectedCodigoAlumnos.clear();
        this.notaCodigoProvisional = '';
        await this.showToast(this.errorMessage(error, 'Codigo de autorizacion no valido.'), 'danger');
      },
    });
  }

  async aplicarCodigo(): Promise<void> {
    if (!this.validarAdministracion()) return;
    const codigo = this.codigoConsultado?.codigo?.trim() || this.codigoCapturado().trim();

    if (!codigo) {
      void this.showToast('Captura el codigo de autorizacion.', 'warning');
      return;
    }

    const codigoInfo = this.codigoConsultado;
    const esProvisional = this.esCodigoFamiliarProvisional(codigoInfo);
    const alumnosSeleccionados = esProvisional
      ? Array.from(this.selectedCodigoAlumnos).map((idmatricula) => ({ idmatricula }))
      : undefined;
    if (esProvisional && alumnosSeleccionados?.length === 0) {
      await this.showToast('Selecciona al menos un alumno para la autorizacion provisional.', 'warning');
      return;
    }

    let accionDuplicidad: 'CONSERVAR' | 'REEMPLAZAR' | undefined;
    const conflictos = (codigoInfo?.conflictosProvisionales ?? [])
      .filter((item) => !esProvisional || this.selectedCodigoAlumnos.has(item.idmatricula));
    if (conflictos.length > 0) {
      const personas = new Set(conflictos.map((item) => item.familiar).filter(Boolean)).size;
      const alumnos = new Set(conflictos.map((item) => item.idmatricula)).size;
      if (codigoInfo?.politicaDuplicadoProvisional === 'BLOQUEAR') {
        const alert = await this.alertController.create({
          header: 'Autorizacion provisional duplicada',
          message: `No es posible continuar: ${alumnos} alumno(s) ya tienen autorizacion provisional para la fecha indicada.`,
          buttons: ['Aceptar'],
        });
        await alert.present();
        return;
      }
      const alert = await this.alertController.create({
        header: 'Autorizacion provisional existente',
        message: `Ya existen ${conflictos.length} autorizacion(es) de ${personas} persona(s) para ${alumnos} alumno(s) en la fecha indicada. Puedes conservarlas o reemplazarlas por la nueva persona.`,
        buttons: [
          { text: 'Cancelar', role: 'cancel' },
          { text: 'Reemplazar anterior', role: 'replace' },
          { text: 'Conservar ambas', role: 'keep' },
        ],
      });
      await alert.present();
      const decision = await alert.onDidDismiss();
      if (decision.role === 'cancel' || !decision.role) return;
      accionDuplicidad = decision.role === 'replace' ? 'REEMPLAZAR' : 'CONSERVAR';
    }

    this.applyingCode = true;
    this.redFamiliarService.aplicarCodigoCompartir(codigo, {
      idorg: this.idorg,
      idfamilia: this.idfamilia,
      accionDuplicidad,
      nota: esProvisional ? this.notaCodigoProvisional.trim() || null : null,
      alumnos: alumnosSeleccionados,
    }).subscribe({
      next: async (resultado) => {
        this.applyingCode = false;
        this.codigoAplicado = resultado;
        this.codigoConsultado = null;
        this.selectedCodigoAlumnos.clear();
        this.notaCodigoProvisional = '';
        await this.showToast('Codigo aplicado correctamente.', 'success');
        this.loading = true;
        this.recargarRed({
          onError: async (error) => {
            await this.showToast(this.errorMessage(error, 'No fue posible refrescar la red familiar.'), 'danger');
          },
        });
      },
      error: async (error) => {
        this.applyingCode = false;
        await this.showToast(this.errorMessage(error, 'No fue posible aplicar el codigo.'), 'danger');
      },
    });
  }

  esCodigoFamiliarProvisional(codigo = this.codigoConsultado): boolean {
    return codigo?.tipoCompartir === 'INVITADO_EXTERNO' && !!codigo.familiarCompartido;
  }

  alumnosNucleoParaCodigo(): AlumnoFamiliar[] {
    return this.alumnos.filter((alumno) => this.esAlumnoNucleo(alumno));
  }

  codigoAlumnoSeleccionado(idmatricula: number): boolean {
    return this.selectedCodigoAlumnos.has(idmatricula);
  }

  toggleCodigoAlumno(idmatricula: number, checked: boolean | null | undefined): void {
    if (checked) this.selectedCodigoAlumnos.add(idmatricula);
    else this.selectedCodigoAlumnos.delete(idmatricula);
  }

  actualizarNotaCodigoProvisional(value: string | null | undefined): void {
    this.notaCodigoProvisional = String(value || '').slice(0, 300);
  }

  async copiarCodigo(codigo: string): Promise<void> {
    if (!this.validarAdministracion()) return;
    try {
      await navigator.clipboard?.writeText(codigo);
      await this.showToast('Codigo copiado.', 'success');
    } catch {
      await this.showToast('No fue posible copiar el codigo.', 'warning');
    }
  }

  async compartirCodigo(codigo: CodigoCompartir): Promise<void> {
    if (!this.validarAdministracion()) return;
    const textoImagen = this.textoCompartirCodigo(codigo);
    const textoAdjunto = this.textoAdjuntoCompartirCodigo(codigo, textoImagen);
    const title = this.tituloCompartirCodigo(codigo);

    if (this.esPaseExterno(codigo)) {
      const sharedWithQr = await this.compartirCodigoConQr(codigo, title, textoImagen, textoAdjunto);
      if (sharedWithQr) {
        return;
      }
    }

    await this.compartirTextoCodigo(title, textoAdjunto);
  }

  cargarCodigosEmitidos(codigoParaEnfocar?: CodigoCompartir): void {
    const idfamilia = this.idfamilia;

    if (!idfamilia) {
      this.codigosEmitidos = [];
      return;
    }

    this.loadingCodigos = true;
    this.redFamiliarService.listarCodigosCompartir(this.idorg, idfamilia).subscribe({
      next: (codigos) => {
        this.codigosEmitidos = codigos;
        this.loadingCodigos = false;
        if (codigoParaEnfocar) {
          this.scrollToIssuedCode(codigoParaEnfocar);
        }
      },
      error: async (error) => {
        this.loadingCodigos = false;
        await this.showToast(this.errorMessage(error, 'No fue posible consultar los codigos emitidos.'), 'danger');
      },
    });
  }

  codigoElementId(codigo: CodigoCompartir): string {
    return `issued-code-${codigo.codigo}`;
  }

  private scrollToIssuedCode(codigo: CodigoCompartir): void {
    setTimeout(() => {
      document.getElementById(this.codigoElementId(codigo))?.scrollIntoView({
        behavior: 'smooth',
        block: 'center',
      });
    }, 100);
  }

  codigoModoLabel(codigo: CodigoCompartir): string {
    if (this.esPaseExterno(codigo)) {
      return 'Pase externo';
    }

    const sujeto = this.codigoEsFamiliar(codigo) ? 'Familiar' : 'Alumnos';
    const modo = codigo.tipoCompartir === 'FAMILIAR_EXISTENTE' ? 'permanente' : 'provisional';
    return `${sujeto} ${modo}`;
  }

  codigoEstadoColor(codigo: CodigoCompartir): 'success' | 'warning' | 'medium' | 'danger' {
    const estado = (codigo.estatusOperativo || codigo.estatus || '').toUpperCase();

    if (estado === 'ACTIVO') {
      return 'success';
    }

    if (estado === 'USADO') {
      return 'warning';
    }

    if (estado === 'VENCIDO' || estado === 'CANCELADO') {
      return 'danger';
    }

    return 'medium';
  }

  alumnoReferencia(alumno: AlumnoFamiliar): string {
    const referencia = alumno.matricula || alumno.curp || 'Sin referencia escolar';
    return alumno.gradoGrupo ? `${referencia} | ${alumno.gradoGrupo}` : referencia;
  }

  codigoAplicadoMensaje(): string {
    if (!this.codigoAplicado) {
      return '';
    }

    if (this.codigoAplicado.familiarCompartido) {
      const familiar = this.codigoAplicado.familiarCompartido.familiar || 'Familiar';
      return `${familiar} agregado a tu red familiar.`;
    }

    return `${this.codigoAplicado.alumnosAgregados || 0} alumno(s) agregados a tu red.`;
  }

  familiarCodigo(codigo: CodigoCompartir): CodigoCompartirFamiliar | null {
    const familiarCompartido = codigo.familiarCompartido as CodigoCompartirFamiliar | CodigoCompartirFamiliar[] | null | undefined;
    return Array.isArray(familiarCompartido)
      ? familiarCompartido[0] ?? null
      : familiarCompartido ?? null;
  }

  private codigoEstaVigente(codigo: CodigoCompartir): boolean {
    const estado = (codigo.estatusOperativo || codigo.estatus || '').toUpperCase();

    if (estado === 'VENCIDO' || estado === 'CANCELADO' || estado === 'INACTIVO' || estado === 'USADO') {
      return false;
    }

    if ((codigo.maxUsos ?? 0) > 0 && (codigo.usosRealizados ?? 0) >= (codigo.maxUsos ?? 0)) {
      return false;
    }

    if (codigo.vigenciaFin) {
      const vigencia = new Date(codigo.vigenciaFin);
      if (!Number.isNaN(vigencia.getTime()) && vigencia.getTime() <= Date.now()) {
        return false;
      }
    }

    return true;
  }

  private async compartirCodigoConQr(codigo: CodigoCompartir, title: string, textoImagen: string, textoAdjunto: string): Promise<boolean> {
    try {
      const qrDataUrl = await this.generarQrPaseDataUrl(codigo, textoImagen);

      if (Capacitor.isNativePlatform()) {
        const fileUri = await this.guardarQrTemporal(codigo.codigo, qrDataUrl);
        if (!fileUri) {
          return false;
        }

        await Share.share({
          title,
          text: textoAdjunto,
          files: [fileUri],
          dialogTitle: 'Compartir pase Seclife',
        });
        return true;
      }

      if (navigator.share) {
        const qrFile = await this.crearQrFile(codigo.codigo, qrDataUrl);
        const nav = navigator as Navigator & { canShare?: (data: ShareData) => boolean };

        if (!nav.canShare || nav.canShare({ files: [qrFile] })) {
          await navigator.share({
            title,
            text: textoAdjunto,
            files: [qrFile],
          });
          return true;
        }
      }
    } catch (error) {
      if (this.shareWasCanceled(error)) {
        return true;
      }
      await this.showToast('No fue posible compartir la imagen QR, se intentara compartir el texto.', 'warning');
    }

    return false;
  }

  private async compartirTextoCodigo(title: string, texto: string): Promise<void> {
    if (Capacitor.isNativePlatform()) {
      try {
        await Share.share({
          title,
          text: texto,
          dialogTitle: 'Compartir codigo Seclife',
        });
        return;
      } catch (error) {
        if (this.shareWasCanceled(error)) {
          return;
        }
      }
    }

    if (navigator.share) {
      try {
        await navigator.share({
          title,
          text: texto,
        });
        return;
      } catch {
        // El usuario pudo cancelar la hoja nativa de compartir.
      }
    }

    try {
      await navigator.clipboard?.writeText(texto);
      await this.showToast('Mensaje copiado para compartir.', 'success');
    } catch {
      await this.showToast('No fue posible abrir compartir ni copiar el mensaje.', 'warning');
    }
  }

  private async generarQrDataUrl(codigo: string): Promise<string> {
    return QRCode.toDataURL(codigo, {
      errorCorrectionLevel: 'M',
      margin: 2,
      width: 512,
      color: {
        dark: '#111827',
        light: '#ffffff',
      },
    });
  }

  private async generarQrPaseDataUrl(codigo: CodigoCompartir, texto: string): Promise<string> {
    const qrDataUrl = await this.generarQrDataUrl(codigo.codigo);
    const qrImage = await this.loadImage(qrDataUrl);
    const canvas = document.createElement('canvas');
    canvas.width = 900;
    canvas.height = 1320;
    const ctx = canvas.getContext('2d');

    if (!ctx) {
      return qrDataUrl;
    }

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 42px Arial';
    ctx.textAlign = 'center';
    ctx.fillText('PASE PROVISIONAL SECLIFE', canvas.width / 2, 88);

    ctx.fillStyle = '#475569';
    ctx.font = '24px Arial';
    ctx.fillText('Presentar identificacion oficial en el Colegio', canvas.width / 2, 126);

    ctx.drawImage(qrImage, 206, 168, 512, 512);

    ctx.fillStyle = '#111827';
    ctx.font = 'bold 54px Arial';
    ctx.fillText(codigo.codigo, canvas.width / 2, 750);

    const fecha = codigo.alumnos?.[0]?.fechaServicio
      ? this.formatDateOnly(codigo.alumnos[0].fechaServicio)
      : this.formatDateOnly(codigo.vigenciaFin);
    ctx.fillStyle = '#2563eb';
    ctx.font = 'bold 30px Arial';
    ctx.fillText(`Fecha: ${fecha}`, canvas.width / 2, 808);

    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 26px Arial';
    ctx.textAlign = 'left';
    ctx.fillText('Alumnos autorizados:', 70, 870);

    ctx.fillStyle = '#334155';
    ctx.font = '24px Arial';
    const alumnos = this.alumnosCodigoTexto(codigo);
    let y = 910;
    for (const alumno of alumnos.slice(0, 6)) {
      const linesAlumno = this.wrapCanvasText(ctx, `- ${alumno}`, 760);
      for (const line of linesAlumno.slice(0, 2)) {
        ctx.fillText(line, 88, y);
        y += 32;
      }
    }

    if (alumnos.length > 6) {
      ctx.fillText(`- ${alumnos.length - 6} alumno(s) mas`, 88, y);
      y += 32;
    }

    y += 18;
    ctx.font = '25px Arial';
    const lines = this.wrapCanvasText(ctx, texto, 760);
    for (const line of lines.slice(0, 5)) {
      ctx.fillText(line, 70, y);
      y += 36;
    }

    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 2;
    ctx.strokeRect(34, 34, canvas.width - 68, canvas.height - 68);

    return canvas.toDataURL('image/png');
  }

  private alumnosCodigoTexto(codigo: CodigoCompartir): string[] {
    return (codigo.alumnos ?? [])
      .map((alumno) => (alumno.alumno || `Matricula ${alumno.idmatricula}`).trim())
      .filter(Boolean);
  }

  private loadImage(dataUrl: string): Promise<HTMLImageElement> {
    return new Promise((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error('No fue posible generar la imagen QR.'));
      image.src = dataUrl;
    });
  }

  private wrapCanvasText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
    const words = text.split(/\s+/).filter(Boolean);
    const lines: string[] = [];
    let line = '';

    for (const word of words) {
      const testLine = line ? `${line} ${word}` : word;
      if (ctx.measureText(testLine).width > maxWidth && line) {
        lines.push(line);
        line = word;
      } else {
        line = testLine;
      }
    }

    if (line) {
      lines.push(line);
    }

    return lines;
  }

  private async guardarQrTemporal(codigo: string, dataUrl: string): Promise<string | null> {
    const data = dataUrl.split(',')[1] ?? dataUrl;
    const fileName = `seclife-pase-${codigo}.png`;
    const result = await Filesystem.writeFile({
      path: fileName,
      data,
      directory: Directory.Cache,
    });

    return result.uri ?? null;
  }

  private async crearQrFile(codigo: string, dataUrl: string): Promise<File> {
    const response = await fetch(dataUrl);
    const blob = await response.blob();
    return new File([blob], `seclife-pase-${codigo}.png`, { type: 'image/png' });
  }

  private tituloCompartirCodigo(codigo: CodigoCompartir): string {
    if (this.esPaseExterno(codigo)) {
      return 'Seclife - Pase provisional QR';
    }

    return this.codigoEsFamiliar(codigo)
      ? 'Seclife - Codigo para compartir familiar'
      : 'Seclife - Codigo para compartir alumnos';
  }

  private esPaseExterno(codigo: CodigoCompartir): boolean {
    if ((codigo.tipoCompartir ?? '').toUpperCase() !== 'INVITADO_EXTERNO') {
      return false;
    }

    const familiar = this.familiarCodigo(codigo);
    return !!familiar?.idinvitadoexterno
      || familiar?.requiereValidacionDocumento === true
      || (codigo.alumnos ?? []).some((alumno) => !!alumno.fechaServicio);
  }
  private textoCompartirCodigo(codigo: CodigoCompartir): string {
    const familia = this.nombreFamilia || 'RED FAMILIAR';

    if (this.esPaseExterno(codigo)) {
      const familiar = this.familiarCodigo(codigo)?.familiar || 'persona externa';
      const fecha = codigo.alumnos?.[0]?.fechaServicio
        ? this.formatDateOnly(codigo.alumnos[0].fechaServicio)
        : this.formatDateOnly(codigo.vigenciaFin);
      return `Pase provisional Seclife para ${familiar}. Familia "${familia}". Codigo: ${codigo.codigo}. Fecha: ${fecha}. Presentar identificacion oficial en el Colegio.`;
    }

    if (this.codigoEsFamiliar(codigo)) {
      const familiar = this.familiarCodigo(codigo)?.familiar || 'miembro familiar';
      return `Mensaje de Seclife para compartir al familiar "${familiar}" de la Familia "${familia}" a traves del codigo: ${codigo.codigo}, favor de agregar en tu aplicacion en la seccion de Codigo recibido.`;
    }

    return `Mensaje de Seclife para compartir alumnos de la Familia "${familia}" a traves del codigo: ${codigo.codigo}, favor de agregar en tu aplicacion en la seccion de Codigo recibido.`;
  }


  private textoAdjuntoCompartirCodigo(codigo: CodigoCompartir, textoFallback: string): string {
    if (this.esPaseExterno(codigo) && codigo.ubicacionMapsUrl) {
      return codigo.ubicacionMapsUrl;
    }

    return textoFallback;
  }

  private codigoEsFamiliar(codigo: CodigoCompartir): boolean {
    return !!codigo.familiarCompartido;
  }

  private shareWasCanceled(error: unknown): boolean {
    const message = String((error as { message?: unknown })?.message ?? error ?? '').toLowerCase();
    return message.includes('cancel');
  }

  private esTipoCompartido(compartido: AlumnoCompartido, tipo: 'PROVISIONAL' | 'PERMANENTE'): boolean {
    const tipoRelacion = (compartido.tipoRelacion ?? '').toUpperCase();
    const origen = (compartido.origen ?? '').toUpperCase();

    if (tipo === 'PERMANENTE') {
      return tipoRelacion === 'COMPARTIDO'
        || tipoRelacion === 'FAMILIAR_COMPARTIDO_PERMANENTE'
        || origen === 'COMPARTIDO';
    }

    return tipoRelacion === 'BRIGADA'
      || tipoRelacion === 'BRIGADA_EVENTO'
      || origen === 'BRIGADA';
  }

  async seleccionarOrigenFoto(
    miembro: MiembroFamiliar,
    galeriaInput: HTMLInputElement,
    camaraInput: HTMLInputElement
  ): Promise<void> {
    if (this.esFamiliarExterno(miembro)) {
      await this.showToast('La fotografia de un familiar externo solo la administra su familia de origen.', 'warning');
      return;
    }

    if (!this.puedeAbrirMenuFoto(miembro)) {
      await this.showToast('La fotografia solo puede modificarse mientras la TAG esta asignada.', 'warning');
      return;
    }

    const actionSheet = await this.actionSheetController.create({
      header: 'Fotografia del familiar',
      buttons: [
        ...(this.puedeVerFotoMiembro(miembro) ? [{
          text: 'Mostrar fotografia', icon: 'image-outline',
          handler: () => { void this.mostrarFotoMiembro(miembro); },
        }] : []),
        ...(this.puedeEditarFotoMiembro(miembro) ? [{
          text: 'Tomar foto',
          icon: 'camera-outline',
          handler: () => {
            camaraInput.click();
          },
        },
        {
          text: 'Elegir de galeria',
          icon: 'images-outline',
          handler: () => {
            galeriaInput.click();
          },
        }] : []),
        {
          text: 'Cancelar',
          icon: 'close-outline',
          role: 'cancel',
        },
      ],
    });

    await actionSheet.present();
  }

  async cargarFotoMiembro(miembro: MiembroFamiliar, event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file || this.fotosEnProceso().has(miembro.idfamiliamiembro)) return;
    if (!this.puedeEditarFotoMiembro(miembro)) {
      await this.showToast('La fotografia solo puede modificarse mientras la TAG esta asignada.', 'warning');
      return;
    }
    if (!file.type.startsWith('image/')) {
      await this.showToast('Selecciona un archivo de imagen.', 'warning');
      return;
    }
    const idfamilia = miembro.idfamilia ?? this.idfamilia;
    if (!idfamilia) return;
    this.fotosEnProceso.update(ids => new Set(ids).add(miembro.idfamiliamiembro));
    let guardada = false;
    try {
      const foto = await this.fileToBase64(file);
      if (this.esInvitadoProvisional(miembro)) {
        if (file.size > 5242880) throw new Error('Selecciona una fotografia de hasta 5 MB.');
        await firstValueFrom(this.redFamiliarService.guardarFotoTemporal(this.idorg, idfamilia, miembro.idfamiliamiembro, foto));
        guardada = true;
        this.upsertMiembroLocal({ ...miembro, foto: null, tieneFoto: true });
        this.rows = await firstValueFrom(this.redFamiliarService.consultarMiRed(this.idorg));
        await this.showToast('Fotografia de la persona temporal actualizada.', 'success');
        return;
      }
      // La fotografia propia no requiere editar datos ni permisos del familiar.
      const actualizado = miembro;
      const idusrbtMiembro = actualizado.idusrbt ?? miembro.idusrbt;
      if (!idusrbtMiembro) throw new Error('No fue posible identificar al familiar.');
      const resultado = await firstValueFrom(this.redFamiliarService.guardarFotoCredencial({
        idorg: this.idorg, idperfil: 4, idusrbtMiembro, fotoBase64: foto,
        fotoContentType: 'image/jpeg', origen: 'APPSECLIFE', procesamientoEstado: 'SIN_PROCESAR',
        procesamientoMetodo: 'RED_FAMILIAR_APP', sitvalidada: true
      }));
      guardada = true;
      this.upsertMiembroLocal({ ...actualizado, foto: null, tieneFoto: true, idsittag: resultado?.idsittag ?? actualizado.idsittag });
      this.rows = await firstValueFrom(this.redFamiliarService.consultarMiRed(this.idorg));
      await this.cargarCredenciales();
      await this.showToast(resultado?.tagActivada ? 'Fotografia actualizada y credencial virtual activada.' : 'Fotografia actualizada.', 'success');
    } catch (error) {
      await this.showToast(guardada ? 'La foto se guardo, pero no fue posible actualizar la vista. Actualiza la red familiar.'
        : this.errorMessage(error, 'No fue posible guardar la fotografia.'), 'danger');
    } finally {
      this.fotosEnProceso.update(ids => { const next = new Set(ids); next.delete(miembro.idfamiliamiembro); return next; });
    }
  }

  fotoSrc(foto?: string | null): string | null {
    if (!foto) {
      return null;
    }

    return /^(data:|https?:\/\/)/i.test(foto) ? foto : `data:image/jpeg;base64,${foto}`;
  }

  miembroTieneFoto(miembro: MiembroFamiliar): boolean {
    return miembro.tieneFoto ?? !!miembro.foto;
  }

  puedeVerFotoMiembro(miembro: MiembroFamiliar): boolean {
    return this.puedeAdministrarRed && !this.esFamiliarExterno(miembro)
      && !miembro.sitMiembroSilencioso && this.miembroTieneFoto(miembro);
  }

  puedeAbrirMenuFoto(miembro: MiembroFamiliar): boolean {
    return this.puedeEditarFotoMiembro(miembro) || this.puedeVerFotoMiembro(miembro);
  }

  async mostrarFotoMiembro(miembro: MiembroFamiliar): Promise<void> {
    const idfamilia = miembro.idfamilia ?? this.idfamilia;
    if (!idfamilia || !this.puedeVerFotoMiembro(miembro)) return;
    const modal = await this.modalController.create({
      component: FotoFamiliarModalComponent,
      componentProps: { idorg: this.idorg, idfamilia, idmiembro: miembro.idfamiliamiembro, nombre: miembro.familiar },
    });
    await modal.present();
  }

  tagEstadoLabel(miembro: MiembroFamiliar): string | null {
    if (this.esInvitadoProvisional(miembro) || !miembro.idtag) {
      return null;
    }

    if (miembro.sitbloqueo) {
      return 'TAG bloqueada';
    }

    switch (miembro.idsittag) {
      case 1:
        return 'TAG asignada';
      case 2:
        return 'TAG en tramite';
      case 3:
        return 'TAG activada';
      default:
        return 'TAG sin estado';
    }
  }

  tagEstadoColor(miembro: MiembroFamiliar): 'success' | 'warning' | 'danger' | 'medium' {
    if (miembro.sitbloqueo) {
      return 'danger';
    }

    if (miembro.idsittag === 2 || miembro.idsittag === 3) {
      return 'success';
    }

    if (miembro.idsittag === 1) {
      return 'warning';
    }

    return 'medium';
  }

  puedeBloquearTag(miembro: MiembroFamiliar): boolean {
    return !!miembro.idtag
      && !this.esMiembroExterno(miembro)
      && !this.esInvitadoProvisional(miembro);
  }

  miembroTieneEdicionLimitada(miembro?: MiembroFamiliar | null): boolean {
    return !!miembro
      && !this.esMiembroExterno(miembro)
      && !this.esInvitadoProvisional(miembro)
      && miembro.idsittag !== 1;
  }

  puedeEditarFotoMiembro(miembro: MiembroFamiliar): boolean {
    return this.puedeAdministrarRed && !this.esFamiliarExterno(miembro)
      && (!this.administracionBloqueadaPorTag || miembro.idusrbt === this.authService.getCurrentUser()?.idusrbt)
      && !miembro.sitMiembroSilencioso
      && (!this.miembroTieneEdicionLimitada(miembro)
        || (!miembro.idtag && miembro.idusrbt === this.authService.getCurrentUser()?.idusrbt));
  }

  miembroFormDatosBloqueados(): boolean {
    return this.miembroTieneEdicionLimitada(this.editingMiembro);
  }

  bloqueoTagLabel(miembro: MiembroFamiliar): string {
    return miembro.sitbloqueo ? 'Desbloquear' : 'Bloquear';
  }

  bloqueoTagIcon(miembro: MiembroFamiliar): string {
    return miembro.sitbloqueo ? 'lock-open-outline' : 'lock-closed-outline';
  }
  codigoTipo(miembro: MiembroFamiliar): string {
    if (this.esInvitadoProvisional(miembro)) {
      return 'PASE QR';
    }

    const codigo = miembro.codigo?.trim() ?? '';
    return /^\d{10}$/.test(codigo) ? 'NFC' : 'QR';
  }

  miembroEntregaColor(miembro: MiembroFamiliar): 'success' | 'medium' | 'warning' {
    if (this.esInvitadoProvisional(miembro)) {
      return this.paseActivoExterno(miembro) ? 'success' : 'warning';
    }

    return miembro.puedeRecoger ? 'success' : 'medium';
  }

  miembroEntregaLabel(miembro: MiembroFamiliar): string {
    if (this.esInvitadoProvisional(miembro)) {
      return this.paseActivoExterno(miembro) ? 'Puede recoger' : 'Requiere pase';
    }

    return miembro.puedeRecoger ? 'Puede recoger' : 'Sin entrega';
  }

  miembroPaseFechaLabel(miembro: MiembroFamiliar): string | null {
    const pase = this.paseActivoExterno(miembro);
    const fecha = pase?.alumnos?.[0]?.fechaServicio ?? pase?.vigenciaFin;
    return fecha ? `Fecha de pase: ${this.formatDateOnly(fecha)}` : null;
  }

  miembroTienePaseActivo(miembro: MiembroFamiliar): boolean {
    return !!this.paseActivoExterno(miembro);
  }

  miembroPaseAccionLabel(miembro: MiembroFamiliar): string {
    return this.miembroTienePaseActivo(miembro) ? 'Ver QR' : 'Pase QR';
  }

  miembroPaseAccionIcon(miembro: MiembroFamiliar): string {
    return this.paseActivoExterno(miembro) ? 'share-social-outline' : 'qr-code-outline';
  }

  private paseActivoExterno(miembro: MiembroFamiliar): CodigoCompartir | null {
    if (!this.esInvitadoProvisional(miembro)) {
      return null;
    }

    return this.codigosEmitidosFamiliaresActivos.find((codigo) => {
      const familiar = this.familiarCodigo(codigo);
      return this.esPaseExterno(codigo) && familiar?.idfamiliamiembro === miembro.idfamiliamiembro;
    }) ?? null;
  }
  esMiembroExterno(miembro: MiembroFamiliar): boolean {
    return miembro.esExterno === true;
  }

  esFamiliarExterno(miembro: MiembroFamiliar): boolean {
    return this.esMiembroExterno(miembro) && !this.esInvitadoProvisional(miembro);
  }

  esInicioFamiliaresExternos(index: number): boolean {
    const miembros = this.familiares;
    return this.esFamiliarExterno(miembros[index])
      && (index === 0 || !this.esFamiliarExterno(miembros[index - 1]));
  }

  esInvitadoProvisional(miembro: MiembroFamiliar): boolean {
    return !!miembro.idinvitadoexterno && !miembro.idusrbt;
  }

  private buildGuardarMiembroRequest(): GuardarMiembroFamiliarRequest {
    const miembro = this.editingMiembro;

    if (this.miembroTieneEdicionLimitada(miembro)) {
      return {
        idorg: this.idorg,
        idusrbtMiembro: miembro?.idusrbt ?? null,
        nombre: this.toUpper(miembro?.nombre || this.firstName(miembro?.familiar ?? '')),
        apellidos: this.toUpper(miembro?.apellidos || this.lastName(miembro?.familiar ?? '')),
        cel: this.miembroForm.cel?.trim() || null,
        emailContacto: this.miembroForm.emailContacto?.trim() || null,
        idparentesco: miembro?.idparentesco ?? 10,
        puedeRecoger: this.miembroForm.puedeRecoger ?? false,
        puedeAdministrar: this.miembroForm.puedeAdministrar ?? false,
        sitMiembroSilencioso: miembro?.sitMiembroSilencioso ?? false,
      };
    }

    return {
      ...this.miembroForm,
      nombre: this.toUpper(this.miembroForm.nombre),
      apellidos: this.toUpper(this.miembroForm.apellidos),
      cel: this.miembroForm.cel?.trim() || null,
      emailContacto: this.miembroForm.emailContacto?.trim() || null,
      idorg: this.idorg,
    };
  }

  private upsertMiembroLocal(miembro: MiembroFamiliar): void {
    if (!miembro.idfamiliamiembro) {
      return;
    }

    this.rows = this.rows.map((row) => {
      const miembros = [...(row.miembros ?? [])];
      const index = miembros.findIndex((item) => item.idfamiliamiembro === miembro.idfamiliamiembro);

      if (index >= 0) {
        miembros[index] = { ...miembros[index], ...miembro };
      } else {
        miembros.push(miembro);
      }

      return { ...row, miembros };
    });
  }

  private removeMiembroLocal(idfamiliamiembro: number): void {
    this.rows = this.rows.map((row) => ({
      ...row,
      miembros: (row.miembros ?? []).filter((miembro) => miembro.idfamiliamiembro !== idfamiliamiembro),
    }));
  }

  private upsertAutoLocal(auto: AutoFamiliar): void {
    if (!auto.idautofamiliar) {
      return;
    }

    this.rows = this.rows.map((row) => {
      const autos = [...(row.autos ?? [])];
      const index = autos.findIndex((item) => item.idautofamiliar === auto.idautofamiliar);

      if (index >= 0) {
        autos[index] = { ...autos[index], ...auto };
      } else {
        autos.push(auto);
      }

      return { ...row, autos };
    });
  }

  private removeAutoLocal(idautofamiliar: number): void {
    this.rows = this.rows.map((row) => ({
      ...row,
      autos: (row.autos ?? []).filter((auto) => auto.idautofamiliar !== idautofamiliar),
    }));
  }

  private removeAlumnoCompartidoLocal(idalumnoautorizacion: number): void {
    this.rows = this.rows.map((row) => ({
      ...row,
      compartidos: (row.compartidos ?? []).filter((compartido) => compartido.idalumnoautorizacion !== idalumnoautorizacion),
    }));
  }

  private removeCodigosDeMiembroLocal(idfamiliamiembro: number): void {
    this.codigosEmitidos = this.codigosEmitidos.filter((codigo) => {
      const familiar = this.familiarCodigo(codigo);
      return familiar?.idfamiliamiembro !== idfamiliamiembro;
    });
  }

  private createMiembroForm(): GuardarMiembroFamiliarRequest {
    return {
      idorg: this.idorg,
      nombre: '',
      apellidos: '',
      cel: '',
      emailContacto: '',
      idparentesco: 10,
      puedeRecoger: true,
      puedeAdministrar: false,
      sitMiembroSilencioso: false,
    };
  }

  private createExternoForm(): GuardarInvitadoExternoProvisionalRequest {
    return {
      idorg: this.idorg,
      nombre: '',
      apellidos: '',
      cel: '',
      emailContacto: '',
      idparentesco: 10,
      observaciones: '',
    };
  }

  private createAutoForm(): GuardarAutoFamiliarRequest {
    return {
      idorg: this.idorg,
      placas: '',
      marca: '',
      modelo: '',
      color: '',
      observaciones: '',
    };
  }

  private createAlumnoForm(): GuardarAlumnoAutorizacionRequest {
    return {
      idorg: this.idorg,
      idmatricula: null,
      matricula: null,
      curp: null,
      alumnoReferencia: null,
      idfamiliamiembro: 0,
      idtiporelacionalumnousr: 0,
      idparentesco: 10,
      fechaInicio: null,
      fechaFin: null,
      puedeRecoger: true,
      puedeVerAcademico: false,
      requiereValidacionDocumento: false,
      estatus: 'ACTIVA',
      origen: 'APP_PADRE',
      comentarios: '',
    };
  }

  private toUpper(value?: string | null): string {
    return (value ?? '').trim().toUpperCase();
  }

  toUpperForm(target: any, key: string): void {
    const value = target[key];
    if (typeof value === 'string') {
      target[key] = value.toUpperCase();
    }
  }

  private defaultShareDate(): string {
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    return this.localDateValue(tomorrow);
  }

  defaultStudentShareDate(): string {
    return this.localDateValue(new Date());
  }

  private shareDateDifference(): number | null {
    const selected = this.parseLocalDate(this.codigoForm().vigenciaFin);
    if (!selected) {
      return null;
    }

    const today = new Date();
    today.setHours(0, 0, 0, 0);
    return Math.round((selected.getTime() - today.getTime()) / 86400000);
  }

  private parseLocalDate(value?: string | null): Date | null {
    const [year, month, day] = (value || '').split('-').map(Number);
    if (!year || !month || !day) {
      return null;
    }

    const date = new Date(year, month - 1, day);
    return Number.isNaN(date.getTime()) ? null : date;
  }

  private localDateValue(date: Date): string {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }

  private endOfDayIso(dateValue: string): string {
    return dateValue ? `${dateValue}T23:59:59` : new Date().toISOString();
  }

  private formatDateOnly(value?: string | null): string {
    if (!value) {
      return 'fecha programada';
    }

    const raw = value.slice(0, 10);
    const parts = raw.split('-');
    return parts.length === 3 ? `${parts[2]}/${parts[1]}/${parts[0]}` : value;
  }

  private familiaNucleoRelacionId(): number {
    const relacion = (this.catalogos.tiposRelacion ?? []).find((tipo) => {
      const text = `${tipo.descripcion ?? ''} ${tipo.nombre ?? ''}`.toUpperCase();
      return text.includes('FAMILIA_NUCLEO') || text.includes('FAMILIA NUCLEO');
    });

    return Number(relacion?.idtiporelacionalumnousr) || 1;
  }

  private resolveAlumnoLookup(value?: string | null): { matricula: string | null; curp: string | null } {
    const reference = (value ?? '').trim();

    if (!reference) {
      return { matricula: null, curp: null };
    }

    const normalized = reference.toUpperCase();
    const looksLikeCurp = /^[A-Z]{4}\d{6}[HM][A-Z]{5}[A-Z0-9]\d$/.test(normalized);

    return looksLikeCurp
      ? { matricula: null, curp: normalized }
      : { matricula: reference, curp: null };
  }

  private errorMessage(error: any, fallback: string): string {
    return error?.error?.message || error?.error?.Message || error?.message || fallback;
  }

  private fileToBase64(file: File): Promise<string> {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const value = String(reader.result || '');
        resolve(value.includes(',') ? value.split(',')[1] : value);
      };
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(file);
    });
  }

  private firstName(fullName?: string | null): string {
    return (fullName ?? '').trim().split(/\s+/)[0] ?? '';
  }

  private lastName(fullName?: string | null): string {
    const parts = (fullName ?? '').trim().split(/\s+/);
    return parts.length > 1 ? parts.slice(1).join(' ') : '';
  }

  private async confirmar(header: string, message: string, confirmText = 'Eliminar'): Promise<boolean> {
    const alert = await this.alertController.create({
      header,
      message,
      buttons: [
        { text: 'Cancelar', role: 'cancel' },
        { text: confirmText, role: 'confirm', cssClass: confirmText === 'Eliminar' || confirmText === 'Bloquear' ? 'danger-button' : undefined },
      ],
    });

    await alert.present();
    const result = await alert.onDidDismiss();
    return result.role === 'confirm';
  }

  private async showToast(message: string, color: 'success' | 'warning' | 'danger' = 'success'): Promise<void> {
    const toast = await this.toastController.create({
      message,
      duration: 2300,
      color,
      position: 'top',
    });

    await toast.present();
  }
}
