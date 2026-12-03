'use client';

import { Calendar } from '@carbon/icons-react';
import { useEffect, useRef, useState } from 'react';
import s from './campoData.module.css';

const paraTexto = (iso: string) => (/^\d{4}-\d{2}-\d{2}$/.test(iso) ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : '');

/** DD/MM/AAAA digitado → AAAA-MM-DD, ou null se não for uma data que existe. */
function paraIso(texto: string): string | null {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(texto);
  if (!m) return null;
  const iso = `${m[3]}-${m[2]}-${m[1]}`;
  const d = new Date(`${iso}T12:00:00`);
  return !isNaN(d.getTime()) && d.toISOString().slice(0, 10) === iso ? iso : null;
}

/** Só dígitos, com as barras no lugar: 03122026 → 03/12/2026. */
function mascarar(v: string): string {
  const d = v.replace(/\D/g, '').slice(0, 8);
  return [d.slice(0, 2), d.slice(2, 4), d.slice(4, 8)].filter(Boolean).join('/');
}

/**
 * Campo de data sempre em DD/MM/AAAA (03/12/2026). O <input type="date"> do navegador segue o idioma do
 * Windows/Chrome e aparece como MM/DD/AAAA em computador em inglês. Aqui se digita a data (as barras entram
 * sozinhas) ou se escolhe no calendário do navegador pelo ícone. `value` e `onChange` em AAAA-MM-DD.
 */
export function CampoData({
  value,
  onChange,
  min,
  max,
  className,
  'aria-label': rotulo,
}: {
  value: string;
  onChange: (iso: string) => void;
  min?: string;
  max?: string;
  className?: string;
  'aria-label'?: string;
}) {
  const [texto, setTexto] = useState(paraTexto(value));
  const calendario = useRef<HTMLInputElement>(null);
  useEffect(() => setTexto(paraTexto(value)), [value]);

  const aceitar = (iso: string | null) => {
    if (!iso || (min && iso < min) || (max && iso > max)) return false;
    if (iso !== value) onChange(iso);
    return true;
  };

  return (
    <span className={`${s.campo} ${className ?? ''}`}>
      <input
        type="text"
        inputMode="numeric"
        placeholder="DD/MM/AAAA"
        aria-label={rotulo}
        value={texto}
        onChange={(e) => {
          const v = mascarar(e.target.value);
          setTexto(v);
          if (v.length === 10) aceitar(paraIso(v));
        }}
        onBlur={() => {
          if (!aceitar(paraIso(texto))) setTexto(paraTexto(value));
        }}
      />
      <button
        type="button"
        className={s.icone}
        aria-label="Abrir calendário"
        tabIndex={-1}
        onClick={() => {
          const c = calendario.current;
          if (!c) return;
          try {
            c.showPicker();
          } catch {
            c.focus();
          }
        }}
      >
        <Calendar size={16} />
      </button>
      <input
        ref={calendario}
        type="date"
        className={s.nativo}
        value={value}
        min={min}
        max={max}
        tabIndex={-1}
        aria-hidden
        onChange={(e) => aceitar(e.target.value || null)}
      />
    </span>
  );
}
