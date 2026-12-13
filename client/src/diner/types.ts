import type { AssistantReply } from '@smartdine/shared';

export interface ChatMessage {
  id: string;
  role: 'diner' | 'assistant';
  text: string;
  /** Voice messages: what Sarvam heard */
  via?: 'text' | 'voice' | 'chip';
  /** The full assistant turn, for cards, questions and the order confirmation */
  reply?: AssistantReply;
  error?: boolean;
}

export type DinerTab = 'ask' | 'menu' | 'order';
