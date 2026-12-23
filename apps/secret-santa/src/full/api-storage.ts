/**
 * Saves one list through the backend
 */
import { getCurrentLanguage } from '@/i18n';
import type { AppSnapshot, DrawMeta, DrawStorage } from '@/storage/types';
import { REDRAW_PROMPT } from '@/stores/history';
import {
  ErrorType,
  SecretSantaError,
  type GeneratedList,
  type Group,
  type Participant,
} from '@/types';
import { messageFor } from './access-store';
import { ApiError, type api } from './client';

type SavedList = Omit<AppSnapshot, 'currentList' | 'history'> & {
  currentDrawId: string | null;
  draws: GeneratedList[];
};

/** Where a refused call has its own text or question */
function keyOf({ code, key }: ApiError): string | undefined {
  if (code === 'already_emailed') return REDRAW_PROMPT;
  return code === 'invalid' ? key : undefined;
}

/** Turns a refused call into an error the stores can show */
function readable(error: unknown): unknown {
  if (!(error instanceof ApiError)) return error;
  return new SecretSantaError(
    ErrorType.VALIDATION_ERROR,
    messageFor(error.code) ?? error.code,
    keyOf(error),
    error.params
  );
}

export function createApiStorage(
  listId: string,
  call: typeof api
): DrawStorage {
  const send = async <T = void>(
    method: Parameters<typeof api>[0],
    path: string,
    ...body: [unknown?]
  ): Promise<T> => {
    try {
      return await call<T>(method, `/api/lists/${listId}${path}`, ...body);
    } catch (error) {
      throw readable(error);
    }
  };

  return {
    async load() {
      const { currentDrawId, draws, ...rest } = await send<SavedList>(
        'GET',
        ''
      );
      return {
        ...rest,
        currentList: draws.find((draw) => draw.id === currentDrawId) ?? null,
        history: draws,
      };
    },

    setDrawName: (name) => send<DrawMeta>('PUT', '/draw-name', { name }),

    addParticipant: async (input) =>
      (await send<{ person: Participant }>('POST', '/people', input)).person,
    updateParticipant: async (id, input) =>
      (await send<{ person: Participant }>('PUT', `/people/${id}`, input))
        .person,
    removeParticipant: (id) => send('DELETE', `/people/${id}`),
    clearParticipants: () => send('DELETE', '/people'),

    createGroup: async (name) =>
      (await send<{ group: Group }>('POST', '/groups', { name })).group,
    addGroupMember: (id, personId) =>
      send('PUT', `/groups/${id}/members/${personId}`),
    removeGroupMember: (id, personId) =>
      send('DELETE', `/groups/${id}/members/${personId}`),
    removeGroup: (id) => send('DELETE', `/groups/${id}`),

    createDraw: (confirmed) =>
      send('POST', '/draws', {
        language: getCurrentLanguage(),
        ...(confirmed ? { confirmed } : {}),
      }),
    selectDraw: (id) => send('POST', `/draws/${id}/select`),
    restoreSetup: (id) => send('POST', `/draws/${id}/restore`),
    reveal: async (drawId, assignmentId, name) =>
      (
        await send<{ receiver: string | null }>(
          'POST',
          `/draws/${drawId}/reveal`,
          { assignmentId, name }
        )
      ).receiver,

    clearCurrentDraw: () => send('DELETE', '/current-draw'),
    clearHistory: () => send('DELETE', '/draws'),
    setHistoryLimit: (count) => send('PUT', '/history-limit', { count }),
    startFresh: () => send('POST', '/start-fresh'),
  };
}
