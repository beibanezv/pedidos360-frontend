import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { TestBed, fakeAsync, tick } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';

import { Catalogo } from './catalogo';
import { AuthService } from '../core/security/auth.service';
import { CognitoAuthService } from '../core/security/cognito-auth.service';
import { Producto } from '../core/models/producto';
import { ExperienciaService } from '../services/experiencia.service';
import { ProductoService } from '../services/producto.service';

describe('Catalogo', () => {
  const ficha = new Producto({
    id: 'tornamesa', nombre: 'Tornamesa A', artistaOMarca: 'Ensayo',
    categoria: 'tornamesa', precioClp: 18990, stock: 4,
  });
  const alternativa = new Producto({ ...ficha.raw, id: 'otra', nombre: 'Tornamesa B' });
  const vinilo = new Producto({ ...ficha.raw, id: 'vinilo', nombre: 'Vinilo A', categoria: 'vinilo' });
  const catalogo = [
    new Producto({ ...ficha.raw, id: 'v1', nombre: 'Vinilo Uno', categoria: 'vinilo', precioClp: 15000, stock: 5 }),
    new Producto({ ...ficha.raw, id: 'v2', nombre: 'Vinilo Dos', categoria: 'vinilo', precioClp: 18000, stock: 2 }),
    ficha,
    new Producto({ ...ficha.raw, id: 'a1', nombre: 'Audífonos Uno', categoria: 'audifono', precioClp: 50000, stock: 3 }),
  ];

  let http: HttpTestingController;

  function configurar(conSesion = true, lista: Producto[] = [ficha]) {
    const sesion = signal(conSesion);
    const general = (productos: Producto[]) => ({ productos, criterio: 'CATALOGO_GENERAL' as const });
    const recomendaciones = jasmine.createSpy('recomendaciones')
      .and.returnValues(of(general([vinilo])), of(general([vinilo])), of(general([alternativa])), of(general([alternativa])), of(general([alternativa])));
    TestBed.configureTestingModule({
      imports: [Catalogo],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: AuthService, useValue: { logueado: () => false } },
        { provide: CognitoAuthService, useValue: { logueadoCognito: sesion } },
        { provide: ProductoService, useValue: { getProductos: () => of(lista), getDetalle: () => of(ficha) } },
        { provide: ExperienciaService, useValue: { recomendaciones } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(Catalogo);
    fixture.detectChanges();
    return { fixture, recomendaciones, sesion };
  }

  afterEach(() => http.verify());

  it('abre el detalle de una recomendación sin agregar al carrito', () => {
    const { fixture } = configurar();
    const boton = fixture.nativeElement.querySelector('app-recomendados .detalle-boton');
    expect(boton).toBeTruthy();
    boton.click();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('dialog').open).toBeTrue();
    fixture.destroy();
  });

  it('explica sugerencias generales cuando no hay categoría reciente', () => {
    const { fixture } = configurar();
    const panel: HTMLElement = fixture.nativeElement.querySelector('.recomendaciones');
    expect(panel.textContent).toContain('Sugerencias generales del catálogo');
    expect(panel.textContent).not.toContain('de la misma categoría');
    fixture.destroy();
  });

  it('explica afinidad reciente sin prometer que todo sea de esa categoría', () => {
    const { fixture, recomendaciones } = configurar();
    recomendaciones.and.returnValue(of({
      productos: [alternativa, vinilo], criterio: 'CATEGORIA_RECIENTE' as const, categoria: 'tornamesa' as const,
    }));
    const panel: HTMLElement = fixture.nativeElement.querySelector('.recomendaciones');
    panel.querySelector('button')?.click();
    fixture.detectChanges();
    expect(panel.textContent).toContain('priorizamos Tornamesas');
    expect(panel.textContent).toContain('sugerencias de otras categorías');
    expect(panel.textContent).not.toContain('de la misma categoría');
    fixture.destroy();
  });

  it('refresca al abrir una ficha aunque la primera lectura aún sea anterior a Kafka', fakeAsync(() => {
    const { fixture, recomendaciones } = configurar();
    const sugerencias: HTMLElement = fixture.nativeElement.querySelector('.recomendaciones');
    expect(sugerencias.textContent).toContain(vinilo.titulo);

    const dialogo: HTMLDialogElement = fixture.nativeElement.querySelector('dialog');
    fixture.nativeElement.querySelector('.featured .detalle-boton').click();
    dialogo.close();
    fixture.detectChanges();
    tick(500);
    fixture.detectChanges();
    expect(sugerencias.textContent).toContain(vinilo.titulo);

    tick(5000);
    fixture.detectChanges();
    expect(sugerencias.textContent).toContain(alternativa.titulo);
    expect(recomendaciones).toHaveBeenCalledTimes(5);
    fixture.destroy();
  }));

  it('avisa si fallan todos los sondeos y permite recuperarse', fakeAsync(() => {
    const { fixture, recomendaciones } = configurar();
    const panel = fixture.nativeElement.querySelector('.recomendaciones');
    recomendaciones.and.returnValue(throwError(() => new Error('503')));
    fixture.nativeElement.querySelector('.featured .detalle-boton').click();
    fixture.detectChanges();
    tick(500);
    fixture.detectChanges();
    expect(panel.textContent).toContain(vinilo.titulo);
    tick(5000);
    fixture.detectChanges();
    expect(panel.textContent).toContain('No pudimos');
    recomendaciones.and.returnValue(of({ productos: [], criterio: 'CATALOGO_GENERAL' as const }));
    panel.querySelector('button').click();
    fixture.detectChanges();
    expect(panel.textContent).toContain('No hay sugerencias');
    fixture.destroy();
  }));

  it('cancela el refresco pendiente cuando termina la sesión', fakeAsync(() => {
    const { fixture, recomendaciones, sesion } = configurar();
    const dialogo: HTMLDialogElement = fixture.nativeElement.querySelector('dialog');
    fixture.nativeElement.querySelector('.featured .detalle-boton').click();
    dialogo.close();
    fixture.detectChanges();
    sesion.set(false);
    fixture.detectChanges();

    tick(6000);
    expect(fixture.nativeElement.querySelector('.recomendaciones')).toBeNull();
    expect(recomendaciones).toHaveBeenCalledTimes(1);
    fixture.destroy();
  }));

  it('usa el botón compartido en la tarjeta y en la ficha', () => {
    const { fixture } = configurar();
    const dialogo: HTMLDialogElement = fixture.nativeElement.querySelector('dialog');
    expect(dialogo.querySelectorAll('app-boton-agregar').length).toBe(0);

    fixture.nativeElement.querySelector('.featured .detalle-boton').click();
    fixture.detectChanges();

    expect(dialogo.querySelectorAll('app-boton-agregar').length).toBe(1);
    expect(dialogo.querySelector('app-boton-agregar button')?.textContent).toContain('Agregar al carrito');
    fixture.destroy();
  });

  it('la ficha se cierra solo cuando el carrito confirma', () => {
    const { fixture } = configurar();
    const dialogo: HTMLDialogElement = fixture.nativeElement.querySelector('dialog');
    fixture.nativeElement.querySelector('.featured .detalle-boton').click();
    fixture.detectChanges();

    const botonFicha = dialogo.querySelector('app-boton-agregar button') as HTMLButtonElement;
    botonFicha.click();
    http.expectOne('http://localhost:8082/carrito/items').flush({ id: 'item-1' });
    fixture.detectChanges();

    expect(dialogo.open).toBeFalse();
    fixture.destroy();
  });

  it('la ficha queda abierta y ofrece reintentar si falla el carrito', () => {
    const { fixture } = configurar();
    const dialogo: HTMLDialogElement = fixture.nativeElement.querySelector('dialog');
    fixture.nativeElement.querySelector('.featured .detalle-boton').click();
    fixture.detectChanges();

    const botonFicha = dialogo.querySelector('app-boton-agregar button') as HTMLButtonElement;
    botonFicha.click();
    http.expectOne('http://localhost:8082/carrito/items').flush('falló', { status: 500, statusText: 'Server Error' });
    fixture.detectChanges();

    expect(dialogo.open).toBeTrue();
    expect(dialogo.textContent).toContain('Reintentar');
    fixture.destroy();
  });

  describe('filtros de categoría', () => {
    function botones(fixture: ReturnType<typeof configurar>['fixture']): HTMLButtonElement[] {
      return Array.from(fixture.nativeElement.querySelectorAll('.filtros .chip')) as HTMLButtonElement[];
    }

    function boton(fixture: ReturnType<typeof configurar>['fixture'], texto: string): HTMLButtonElement {
      const encontrado = botones(fixture).find((b) => b.textContent?.trim() === texto);
      if (!encontrado) throw new Error(`No se encontró el botón ${texto}`);
      return encontrado;
    }

    it('ofrece las cinco categorías y filtra actualizando conteo y estado seleccionado', () => {
      const { fixture } = configurar(true, catalogo);
      const grupo = fixture.nativeElement.querySelector('[role="group"]');
      expect(grupo.getAttribute('aria-label')).toBe('Filtrar por categoría');
      expect(botones(fixture).map((b) => b.textContent?.trim()))
        .toEqual(['Todos', 'Vinilos', 'Tornamesas', 'Audífonos', 'Amplificadores']);

      const conteo = fixture.nativeElement.querySelector('.count');
      expect(conteo.textContent.trim()).toBe('4 productos');
      expect(boton(fixture, 'Todos').getAttribute('aria-pressed')).toBe('true');
      expect(boton(fixture, 'Vinilos').getAttribute('aria-pressed')).toBe('false');

      boton(fixture, 'Vinilos').click();
      fixture.detectChanges();

      expect(boton(fixture, 'Todos').getAttribute('aria-pressed')).toBe('false');
      expect(boton(fixture, 'Vinilos').getAttribute('aria-pressed')).toBe('true');
      expect(conteo.textContent.trim()).toBe('2 productos');
      const tarjetas = fixture.nativeElement.querySelectorAll('.featured .grid .product-card');
      expect(tarjetas.length).toBe(2);
      expect(fixture.nativeElement.querySelector('.featured .grid').textContent).toContain('Vinilo Uno');
      expect(fixture.nativeElement.querySelector('.featured .grid').textContent).not.toContain('Tornamesa A');
      fixture.destroy();
    });

    it('usa singular en el conteo y muestra el estado vacío con retorno a Todos', () => {
      const { fixture } = configurar(true, catalogo);
      const conteo = fixture.nativeElement.querySelector('.count');

      boton(fixture, 'Tornamesas').click();
      fixture.detectChanges();
      expect(conteo.textContent.trim()).toBe('1 producto');
      expect(fixture.nativeElement.querySelectorAll('.featured .grid .product-card').length).toBe(1);

      boton(fixture, 'Amplificadores').click();
      fixture.detectChanges();
      expect(conteo.textContent.trim()).toBe('0 productos');
      expect(boton(fixture, 'Amplificadores').getAttribute('aria-pressed')).toBe('true');
      expect(fixture.nativeElement.querySelector('.featured .grid')).toBeNull();
      const vacio = fixture.nativeElement.querySelector('.vacio');
      expect(vacio.textContent).toContain('No hay productos en esta categoría');

      const volver = vacio.querySelector('button') as HTMLButtonElement;
      expect(volver.textContent.trim()).toBe('Ver todos');
      volver.click();
      fixture.detectChanges();
      expect(boton(fixture, 'Todos').getAttribute('aria-pressed')).toBe('true');
      expect(conteo.textContent.trim()).toBe('4 productos');
      expect(fixture.nativeElement.querySelectorAll('.featured .grid .product-card').length).toBe(4);
      fixture.destroy();
    });

    it('filtra Audífonos y no pierde recomendaciones ni ficha', () => {
      const { fixture } = configurar(true, catalogo);
      boton(fixture, 'Audífonos').click();
      fixture.detectChanges();

      expect(fixture.nativeElement.querySelector('.count').textContent.trim()).toBe('1 producto');
      expect(fixture.nativeElement.querySelector('.featured .grid').textContent).toContain('Audífonos Uno');
      expect(fixture.nativeElement.querySelector('.recomendaciones')).toBeTruthy();

      fixture.nativeElement.querySelector('.featured .detalle-boton').click();
      fixture.detectChanges();
      expect(fixture.nativeElement.querySelector('dialog').open).toBeTrue();
      fixture.destroy();
    });
  });
});
