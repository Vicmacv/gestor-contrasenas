import { describe, expect, it } from 'vitest';
import { actualizarEntrada, filtrarEntradas, nuevaEntrada, urlSegura, type DatosEntrada } from './entradas';

const base: DatosEntrada = { nombre: 'Café Central', usuario: 'u', contrasena: 'p', url: '', notas: '', categoria: 'Compras' };

describe('entradas', () => {
  it('crea con id único y fechas', () => {
    const a = nuevaEntrada(base, 10);
    const b = nuevaEntrada(base, 10);
    expect(a.id).not.toBe(b.id);
    expect([a.creada, a.modificada]).toEqual([10, 10]);
  });

  it('actualizar conserva id y creación, cambia modificación', () => {
    const a = nuevaEntrada(base, 10);
    const b = actualizarEntrada(a, { ...base, nombre: 'Otro' }, 99);
    expect(b).toMatchObject({ id: a.id, creada: 10, modificada: 99, nombre: 'Otro' });
  });

  it('busca sin distinguir mayúsculas ni acentos, y ordena', () => {
    const lista = [
      nuevaEntrada({ ...base, nombre: 'Banco Uno', categoria: 'Bancos' }),
      nuevaEntrada({ ...base, nombre: 'Café Central' }),
      nuevaEntrada({ ...base, nombre: 'Amazon' }),
    ];
    expect(filtrarEntradas(lista, 'CAFE', 'Todas').map((e) => e.nombre)).toEqual(['Café Central']);
    expect(filtrarEntradas(lista, '', 'Todas').map((e) => e.nombre)).toEqual(['Amazon', 'Banco Uno', 'Café Central']);
  });

  it('filtra por categoría y combina con la búsqueda', () => {
    const lista = [
      nuevaEntrada({ ...base, nombre: 'Banco Uno', categoria: 'Bancos' }),
      nuevaEntrada({ ...base, nombre: 'Banco Dos', categoria: 'Otros' }),
    ];
    expect(filtrarEntradas(lista, '', 'Bancos')).toHaveLength(1);
    expect(filtrarEntradas(lista, 'dos', 'Bancos')).toHaveLength(0);
  });

  it('solo permite enlaces http(s)', () => {
    expect(urlSegura('https://ejemplo.com/x')).toBe('https://ejemplo.com/x');
    expect(urlSegura('javascript:alert(1)')).toBeNull();
    expect(urlSegura('ejemplo.com')).toBeNull();
    expect(urlSegura('')).toBeNull();
  });
});
