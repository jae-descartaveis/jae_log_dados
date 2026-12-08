/**
 * Mapa de pallets (08/12/2026): tipos e formatação, sem acesso a banco (usado pela tela e pelo servidor).
 * A ocupação vem do WMS Nexus (lib/estoque/palletsBanco.ts).
 */
import type { Galpao } from './picking';

/** Estado do endereço, igual à legenda do WMS: vazio, ocupado (com saldo) ou empenhado (com saldo reservado). */
export type EstadoEndereco = 0 | 1 | 2;
export const VAZIO = 0;
export const OCUPADO = 1;
export const EMPENHADO = 2;

/** Endereço compacto no resumo: [rua, prédio, nível, apto, estado, produtos]. */
export type EnderecoMapa = [number, number, number, number, EstadoEndereco, number];

export interface ResumoMapa {
  enderecos: number;
  ocupados: number;
  empenhados: number;
  vagos: number;
  skus: number;
  saldo: number;
  ruas: { rua: number; total: number; ocupados: number }[];
  mapa: EnderecoMapa[];
  top: { codigo: string; descricao: string; saldo: number; um: string }[];
  /** Linhas do WMS que não entraram (rua ou prédio fora do padrão numérico). */
  ignoradas: number;
}

export interface MapaPallets {
  galpao: Galpao;
  lidoEm: string;
  lidoPor: string | null;
  resumo: ResumoMapa;
}

export interface ProdutoEndereco {
  rua: number;
  predio: number;
  nivel: number;
  apto: number;
  codEndereco: string;
  codigo: string;
  descricao: string;
  um: string;
  priorizacao: string;
  saldo: number;
  empenho: number;
}

/** Endereço no formato do WMS: 101.52.16.00.01. */
export const fmtEnderecoWms = (galpao: number, rua: number, predio: number, nivel: number, apto: number) =>
  [String(galpao), ...[rua, predio, nivel, apto].map((n) => String(n).padStart(2, '0'))].join('.');
export const chaveEndereco = (rua: number, predio: number, nivel: number, apto: number) => `${rua}-${predio}-${nivel}-${apto}`;

/** Leitura vale 1 hora: depois disso a tela lê o WMS de novo ao abrir. */
// O robô (GitHub Actions) lê o WMS de hora em hora, das 7h às 19h; a tela só lê sozinha se a cópia passou de 70 min
// (robô atrasado ou fora do horário).
export const VALIDADE_MAPA_MS = 70 * 60 * 1000;
