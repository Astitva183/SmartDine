import { z } from 'zod';

export const AddItemOpSchema = z.object({
  op: z.literal('add_item'),
  menu_item_id: z.string().min(1),
  quantity: z.number().int().positive(),
  modifiers: z.array(z.string().min(1)),
});

export const UpdateQuantityOpSchema = z.object({
  op: z.literal('update_quantity'),
  target: z.string().min(1),
  quantity: z.number().int().positive(),
});

export const RemoveItemOpSchema = z.object({
  op: z.literal('remove_item'),
  target: z.string().min(1),
});

export const AddModifierOpSchema = z.object({
  op: z.literal('add_modifier'),
  target: z.string().min(1),
  modifier: z.string().min(1),
});

export const RemoveModifierOpSchema = z.object({
  op: z.literal('remove_modifier'),
  target: z.string().min(1),
  modifier: z.string().min(1),
});

export const AskQuestionOpSchema = z.object({
  op: z.literal('ask_question'),
  question: z.string().min(1),
  options: z.array(z.string().min(1)).min(2).max(4),
  ambiguity_type: z.enum(['item', 'quantity', 'modifier', 'general']).optional(),
});

export const ParseOperationSchema = z.discriminatedUnion('op', [
  AddItemOpSchema,
  UpdateQuantityOpSchema,
  RemoveItemOpSchema,
  AddModifierOpSchema,
  RemoveModifierOpSchema,
  AskQuestionOpSchema,
]);

export const UnavailableItemReportSchema = z.object({
  requested: z.string().min(1),
  alternatives: z.array(z.string().min(1)).max(3),
  alternatives_requested: z.boolean().optional(),
});

export const UnsupportedModifierReportSchema = z.object({
  menu_item_id: z.string().min(1),
  item_name: z.string().min(1),
  modifier: z.string().min(1),
  valid_options: z.array(z.string().min(1)),
  quantity: z.number().int().positive().optional(),
});

export const ParseResponseSchema = z.object({
  operations: z.array(ParseOperationSchema),
  unavailable: z.array(UnavailableItemReportSchema),
  unknown: z.array(z.string().min(1)),
  unsupported_modifiers: z.array(UnsupportedModifierReportSchema).optional(),
  corrected_transcript: z.string().max(600).optional(),
});

export const TicketItemStatusSchema = z.enum([
  'new',
  'acknowledged',
  'preparing',
  'ready',
  'removed',
  'cannot_make',
]);

export const CreateTicketPayloadSchema = z.object({
  table_number: z.number().int().positive(),
  waiter_name: z.string().trim().min(1).max(80),
  raw_transcript: z.string().default(''),
  items: z
    .array(
      z.object({
        menu_item_id: z.string().min(1),
        quantity: z.number().int().positive(),
        modifiers: z.array(z.string().min(1)),
      })
    )
    .min(1),
});

export const UpdateTicketPayloadSchema = z.object({
  raw_transcript: z.string().optional(),
  already_started_confirmed: z.boolean().optional(),
  items: z
    .array(
      z.object({
        id: z.string().uuid().optional(),
        menu_item_id: z.string().min(1),
        quantity: z.number().int().positive(),
        modifiers: z.array(z.string().min(1)),
        item_status: TicketItemStatusSchema.optional(),
        is_changed: z.boolean().optional(),
        change_note: z.string().nullable().optional(),
      })
    )
    .min(1),
});

export const UpdateTicketItemStatusPayloadSchema = z.object({
  item_status: TicketItemStatusSchema,
  acknowledge_removal: z.boolean().optional(),
});

export const ToggleMenuAvailabilityPayloadSchema = z.object({
  available: z.boolean(),
});

export const OrderLineInputSchema = z.object({
  line_id: z.string().min(1),
  menu_item_id: z.string().min(1),
  quantity: z.number().int().positive(),
  modifiers: z.array(z.string().min(1)),
  item_status: TicketItemStatusSchema.optional(),
});

export const ParseRequestPayloadSchema = z.object({
  transcript: z.string().trim().min(1).max(2000),
  table_number: z.number().int().positive(),
  current_draft_or_ticket: z.array(OrderLineInputSchema).default([]),
  use_demo: z.boolean().optional(),
});
