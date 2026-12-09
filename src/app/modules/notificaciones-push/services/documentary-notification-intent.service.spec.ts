import { NavigationEnd } from '@angular/router';
import { of, Subject, throwError } from 'rxjs';
import { DocumentaryNotificationIntentService } from './documentary-notification-intent.service';
import { NotificacionesPushRegistrationService } from './notificaciones-push-registration.service';
import { Capacitor } from '@capacitor/core';

describe('Documentary notification authentication continuity', () => {
  const key = 'seclife.mobile.push.documentaryIntent.v1';
  const route = '/expediente-documental';
  const payload = { route, idnotificacion: 274115, idusrDestino: 20425, idorg: 1011 };
  let authenticated: boolean;
  let account: { idusrbt: number; idorg: number };
  let auth: any;
  let api: any;
  let router: any;
  let toast: any;
  let service: DocumentaryNotificationIntentService;
  const create = () => new DocumentaryNotificationIntentService(auth, api, router, toast);

  beforeEach(() => {
    localStorage.removeItem(key);
    authenticated = false;
    account = { idusrbt: 20425, idorg: 1011 };
    auth = {
      isAuthenticated: () => authenticated, getCurrentUser: () => account,
      isSupportSession: jasmine.createSpy().and.returnValue(false),
      loadAppMenu: jasmine.createSpy().and.returnValue(of([])),
      canAccessAppRoute: jasmine.createSpy().and.returnValue(true)
    };
    api = { marcarLeida: jasmine.createSpy().and.returnValue(of(true)) };
    router = { navigated: true, url: '/auth/login', events: new Subject(),
      navigateByUrl: jasmine.createSpy().and.callFake(async (url: string) => { router.url = url; return true; }) };
    toast = { create: jasmine.createSpy().and.resolveTo({ present: async () => undefined }) };
    service = create();
  });
  afterEach(() => localStorage.removeItem(key));

  it('requests login without API access, restores intent and opens only after ownership confirmation', async () => {
    await service.handle(payload);
    expect(router.url).toBe('/auth/login');
    expect(api.marcarLeida).not.toHaveBeenCalled();
    service = create();
    authenticated = true;
    await service.afterLogin();
    expect(api.marcarLeida).toHaveBeenCalledOnceWith(274115);
    expect(router.url).toBe(route);
    expect(localStorage.getItem(key)).toBeNull();
  });

  for (const mismatch of [{ idusrbt: 999, idorg: 1011 }, { idusrbt: 20425, idorg: 1003 }]) {
    it('rejects a different user or organization and allows explicit account correction', async () => {
      authenticated = true;
      account = mismatch;
      await service.handle(payload);
      expect(api.marcarLeida).not.toHaveBeenCalled();
      expect(auth.loadAppMenu).not.toHaveBeenCalled();
      account = { idusrbt: 20425, idorg: 1011 };
      await service.afterLogin();
      expect(router.url).toBe(route);
    });
  }

  it('does not accept arbitrary routes or missing recipient identifiers', async () => {
    authenticated = true;
    for (const data of [{ ...payload, route: route + '/../cuenta' }, { route }, { ...payload, idorg: -1 }]) {
      expect(await service.handle(data)).toBeTrue();
    }
    expect(api.marcarLeida).not.toHaveBeenCalled();
    expect(router.navigateByUrl).not.toHaveBeenCalled();
  });

  it('rejects a server ownership denial even with matching payload identifiers', async () => {
    authenticated = true;
    api.marcarLeida.and.returnValue(of(false));
    await service.handle(payload);
    expect(router.navigateByUrl).not.toHaveBeenCalled();
    expect(localStorage.getItem(key)).toBeNull();
  });

  it('requires module permission and rejects support sessions', async () => {
    authenticated = true;
    auth.canAccessAppRoute.and.returnValue(false);
    await service.handle(payload);
    expect(api.marcarLeida).not.toHaveBeenCalled();
    auth.canAccessAppRoute.and.returnValue(true);
    auth.isSupportSession.and.returnValue(true);
    await service.handle(payload);
    expect(api.marcarLeida).not.toHaveBeenCalled();
    expect(router.navigateByUrl).not.toHaveBeenCalled();
  });

  it('does not navigate when the session changes during the server request', async () => {
    authenticated = true;
    const response = new Subject<boolean>();
    api.marcarLeida.and.returnValue(response);
    const pending = service.handle(payload);
    for (let i = 0; i < 10; i++) await Promise.resolve();
    expect(api.marcarLeida).toHaveBeenCalled();
    account = { idusrbt: 999, idorg: 1011 };
    response.next(true);
    response.complete();
    await pending;
    expect(router.navigateByUrl).not.toHaveBeenCalled();
  });

  it('keeps a transient failure pending without opening the module', async () => {
    authenticated = true;
    api.marcarLeida.and.returnValue(throwError(() => new Error('network')));
    await service.handle(payload);
    expect(router.navigateByUrl).not.toHaveBeenCalled();
    expect(localStorage.getItem(key)).not.toBeNull();
  });

  it('expires a pending intent after thirty minutes', async () => {
    await service.handle(payload);
    const now = Date.now();
    spyOn(Date, 'now').and.returnValue(now + 30 * 60 * 1000);
    authenticated = true;
    await service.afterLogin();
    expect(api.marcarLeida).not.toHaveBeenCalled();
    expect(router.url).toBe('/home');
  });

  it('ignores corrupt persisted data', async () => {
    localStorage.setItem(key, '{invalid');
    service = create();
    authenticated = true;
    await service.afterLogin();
    expect(router.url).toBe('/home');
    expect(api.marcarLeida).not.toHaveBeenCalled();
  });

  it('waits for initial routing on a cold start', async () => {
    router.navigated = false;
    const pending = service.handle(payload);
    await Promise.resolve();
    expect(router.navigateByUrl).not.toHaveBeenCalled();
    router.events.next(new NavigationEnd(1, '/auth/login', '/auth/login'));
    await pending;
    expect(router.url).toBe('/auth/login');
  });

  it('leaves unrelated notifications to the existing handler', async () => {
    expect(await service.handle({ route: '/credencial' })).toBeFalse();
    expect(router.navigateByUrl).not.toHaveBeenCalled();
  });
});

describe('Native notification listener lifecycle', () => {
  it('installs taps without a session, only once, and keeps them after logout', async () => {
    spyOn(Capacitor, 'isNativePlatform').and.returnValue(true);
    const callbacks = new Map<string, (value: any) => void>();
    const remove = jasmine.createSpy().and.resolveTo();
    const add = jasmine.createSpy().and.callFake((event: string, callback: any) => {
      callbacks.set(event, callback);
      return Promise.resolve({ remove });
    });
    const register = jasmine.createSpy().and.resolveTo();
    const intent = { handle: jasmine.createSpy().and.resolveTo(true) };
    const service = new NotificacionesPushRegistrationService(
      { isAuthenticated: () => false } as any, {} as any, {} as any, {} as any, intent as any);
    (service as any).pushNotifications = { addListener: add, register };
    spyOn<any>(service, 'setAppBadgeCountSafely').and.resolveTo();
    localStorage.removeItem('seclife.mobile.push.deviceId');
    await service.initializeListeners();
    await service.initializeListeners();
    expect(add.calls.count()).toBe(4);
    expect(add.calls.first().args[0]).toBe('pushNotificationActionPerformed');
    expect(register).not.toHaveBeenCalled();
    await service.unregisterCurrentDevice();
    expect(remove).not.toHaveBeenCalled();
    const data = { route: '/expediente-documental', idnotificacion: 1, idusrDestino: 20425, idorg: 1011 };
    callbacks.get('pushNotificationActionPerformed')!({ notification: { data } });
    await Promise.resolve();
    expect(intent.handle).toHaveBeenCalledOnceWith(data);
  });
});
