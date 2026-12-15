import { describe, expect, it } from 'vitest';
import { evaluarFortaleza } from './fortaleza';
import { generarContrasena, OPCIONES_POR_DEFECTO } from './generador';

describe('indicador de fortaleza', () => {
  it.each(['', '123456', 'password', 'abcdefgh', 'aaaaaaaaaa', 'corta1!', 'Password1'])('«%s» es débil', (p) => {
    expect(evaluarFortaleza(p).nivel).toBe('débil');
  });

  it('una contraseña mediana es media', () => {
    expect(evaluarFortaleza('Clave-IG-111').nivel).toBe('media');
  });

  it('una frase larga y una generada son fuertes', () => {
    expect(evaluarFortaleza('caballo grapa bateria correcta 2026').nivel).toBe('fuerte');
    expect(evaluarFortaleza(generarContrasena(OPCIONES_POR_DEFECTO)).nivel).toBe('fuerte');
  });

  it('crece con la longitud', () => {
    expect(evaluarFortaleza('xK9#mQ2$vL7!pR4').bits).toBeGreaterThan(evaluarFortaleza('xK9#mQ2$').bits);
  });
});
