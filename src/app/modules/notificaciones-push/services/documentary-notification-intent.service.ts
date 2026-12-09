import { Injectable } from '@angular/core';
import { NavigationEnd, Router } from '@angular/router';
import { ToastController } from '@ionic/angular';
import { filter, firstValueFrom, take, timeout } from 'rxjs';
import { AuthService } from '../../../core/auth/auth.service';
import { NotificacionesPushService } from './notificaciones-push.service';

const KEY = 'seclife.mobile.push.documentaryIntent.v1';
const ROUTE = '/expediente-documental';
const TTL = 30 * 60 * 1000;
interface Intent { notification: number; user: number; org: number; created: number; }

function positiveId(value: unknown): number | null {
  if (typeof value !== 'number' && (typeof value !== 'string' || !/^\d+$/.test(value))) return null;
  const id = Number(value);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

@Injectable({ providedIn: 'root' })
export class DocumentaryNotificationIntentService {
  private pending: Intent | null = this.restore();
  private navigation: Promise<void> = Promise.resolve();

  constructor(private readonly auth: AuthService, private readonly notifications: NotificacionesPushService,
    private readonly router: Router, private readonly toast: ToastController) {}

  async handle(data?: Record<string, unknown>): Promise<boolean> {
    const route = data?.['route'] ?? data?.['ruta'];
    if (data?.['tipoEvento'] !== 'EXPEDIENTE_RECORDATORIO'
      && !(typeof route === 'string' && route.startsWith(ROUTE))) return false;
    const notification = positiveId(data?.['idnotificacion']);
    const user = positiveId(data?.['idusrDestino']);
    const org = positiveId(data?.['idorg']);
    if (!notification || !user || !org || (route !== undefined && route !== ROUTE)) {
      await this.message('No se pudo validar el destinatario de este aviso. Consulta tus notificaciones desde tu cuenta.');
      return true;
    }
    // Persist only routing identifiers, never payload text, contact details or credentials.
    this.pending = { notification, user, org, created: Date.now() };
    try { localStorage.setItem(KEY, JSON.stringify(this.pending)); } catch { /* Memory-only continuation remains available. */ }
    await this.serial(async () => { await this.resume(); });
    return true;
  }

  async afterLogin(): Promise<void> {
    await this.serial(async () => {
      const result = await this.resume();
      if (result === 'none' || result === 'blocked') {
        // Do not overwrite a destination opened by a simultaneous native tap.
        if (this.router.url !== ROUTE) await this.router.navigateByUrl('/home', { replaceUrl: true });
      }
    });
  }

  private serial(action: () => Promise<void>): Promise<void> {
    const next = this.navigation.then(action, action);
    this.navigation = next.catch(() => undefined);
    return next;
  }

  private async resume(): Promise<'none' | 'blocked' | 'login' | 'opened'> {
    if (!this.router.navigated) {
      await firstValueFrom(this.router.events.pipe(filter(e => e instanceof NavigationEnd), take(1), timeout(15000)));
    }
    const intent = this.pending;
    if (!intent) return 'none';
    if (Date.now() - intent.created >= TTL || intent.created > Date.now()) {
      this.clear(intent);
      await this.message('El acceso pendiente del aviso vencio. Consulta el expediente desde tu cuenta.');
      return 'blocked';
    }
    if (!this.auth.isAuthenticated()) {
      await this.router.navigateByUrl('/auth/login', { replaceUrl: true });
      return 'login';
    }
    const account = this.auth.getCurrentUser();
    const matches = () => this.auth.isAuthenticated() && !this.auth.isSupportSession()
      && this.auth.getCurrentUser() === account && Number(account?.idusrbt) === intent.user
      && Number(account?.idorg) === intent.org && this.pending === intent;
    if (!matches()) {
      await this.message('Este aviso corresponde a otra cuenta. Cierra sesion e ingresa con la cuenta destinataria.');
      return 'blocked';
    }
    try {
      await firstValueFrom(this.auth.loadAppMenu().pipe(timeout(15000)));
      if (!matches()) return 'blocked';
      if (!this.auth.canAccessAppRoute(ROUTE)) {
        this.clear(intent);
        await this.message('Tu cuenta no tiene acceso al expediente documental. Consulta al Colegio.');
        return 'blocked';
      }
      // The existing API checks notification ownership with authenticated claims.
      const owned = await firstValueFrom(this.notifications.marcarLeida(intent.notification).pipe(timeout(15000)));
      if (!matches()) return 'blocked';
      if (!owned) {
        this.clear(intent);
        await this.message('El aviso no esta disponible para esta cuenta. Consulta tus notificaciones.');
        return 'blocked';
      }
      if (await this.router.navigateByUrl(ROUTE, { replaceUrl: true })) {
        this.clear(intent);
        return 'opened';
      }
      return 'blocked';
    } catch {
      await this.message('No se pudo validar el aviso. Conservamos el acceso pendiente por unos minutos; vuelve a intentarlo desde la notificacion.');
      return 'blocked';
    }
  }

  private restore(): Intent | null {
    try {
      const raw = localStorage.getItem(KEY);
      if (!raw) return null;
      const value = JSON.parse(raw) as Intent;
      if (positiveId(value.notification) && positiveId(value.user) && positiveId(value.org)
        && typeof value.created === 'number' && Number.isFinite(value.created)
        && value.created <= Date.now() && Date.now() - value.created < TTL) {
        return { notification: Number(value.notification), user: Number(value.user), org: Number(value.org), created: value.created };
      }
    } catch { /* Invalid persisted state never grants navigation. */ }
    try { localStorage.removeItem(KEY); } catch { /* Storage can be unavailable. */ }
    return null;
  }

  private clear(intent: Intent): void {
    if (this.pending !== intent) return;
    this.pending = null;
    try { localStorage.removeItem(KEY); } catch { /* In-memory state is already cleared. */ }
  }

  private async message(text: string): Promise<void> {
    const toast = await this.toast.create({ message: text, duration: 6500, position: 'top' });
    await toast.present();
  }
}
