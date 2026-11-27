'use client';

import { useState } from 'react';

/** Número → "1.234,56" (vazio quando null). */
const formatar = (v: number | null) => (v === null ? '' : v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));

/** Só os dígitos digitados viram centavos: "123456" → "1.234,56". */
const deDigitos = (texto: string) => {
  const d = texto.replace(/\D/g, '').replace(/^0+/, '').slice(0, 13);
  return d ? formatar(Number(d) / 100) : '';
};

/**
 * Campo de valor em R$ (27/11/2026): a pessoa digita só números e o campo põe o ponto do milhar e a vírgula
 * dos centavos sozinho (1 → 0,01; 1234 → 12,34; 123456 → 1.234,56). Vai no formulário como "1.234,56";
 * quem lê converte tirando os pontos e trocando a vírgula por ponto.
 */
export function CampoMoeda({ name, valor, className, ...resto }: { name: string; valor: number | null } & Omit<React.InputHTMLAttributes<HTMLInputElement>, 'value' | 'defaultValue' | 'onChange' | 'name'>) {
  const [texto, setTexto] = useState(() => formatar(valor));
  return (
    <input
      {...resto}
      name={name}
      value={texto}
      onChange={(e) => setTexto(deDigitos(e.target.value))}
      inputMode="numeric"
      autoComplete="off"
      className={className}
      style={{ textAlign: 'right', ...resto.style }}
    />
  );
}
