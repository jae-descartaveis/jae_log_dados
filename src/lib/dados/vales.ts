/**
 * Tipos e regras dos vales que valem tanto no servidor quanto no navegador (sem credenciais do Google).
 * Vale = documento com código próprio, gerado quando há problema na entrega original, para resolver com
 * reposição, coleta ou troca de item (itens 47 e 54).
 */

export interface Vale {
  data: string;
  codigo: string;
  /** 1, 2... quando o mesmo código aparece mais de uma vez no dia. */
  n: number;
  seq: number | null;
  motorista: string;
  placa: string;
  ajudante: string;
  cliente: string;
  rota: string;
  /** SIM = realizado; NÃO = não realizado (com motivo); null = sem retorno ainda. */
  status: 'SIM' | 'NÃO' | null;
  motivo: string;
  tratativa: string;
  /** Ao vivo: em quantos dias ANTERIORES o mesmo código já saiu (0 = primeira ida). */
  idasAnteriores?: number;
}

export interface LeituraVales {
  estado: 'ok' | 'sem_aba' | 'nao_configurado' | 'erro';
  data: string;
  aba: string;
  vales: Vale[];
  lidoEm: string;
  mensagem?: string;
}

/** Régua base do sistema: só entram vales de 22/09/2026 em diante (início do histórico de operações). */
export const INICIO_VALES = '2026-09-22';

/** Placa só com letras e números, para comparar com a planilha diária ("HRU 7C47" = "HRU7C47"). */
export const placaChave = (p: string) => String(p ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
