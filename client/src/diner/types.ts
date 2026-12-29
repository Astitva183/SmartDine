import type { AssistantReply, DinerLanguage } from '@smartdine/shared';

export interface ChatMessage {
  id: string;
  role: 'diner' | 'assistant';
  text: string;
  /** Voice messages: what Sarvam heard */
  via?: 'text' | 'voice' | 'chip';
  /** The full assistant turn, for cards, questions and the order confirmation */
  reply?: AssistantReply;
  error?: boolean;
  /** The language it is in, when that differs from the table's (heard in another language) */
  lang?: DinerLanguage;
}

export type DinerTab = 'ask' | 'menu' | 'order';
