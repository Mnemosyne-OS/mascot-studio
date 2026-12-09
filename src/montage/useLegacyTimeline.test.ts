import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { parseTimelineJson } from '@mascot-engine';
import { LIBRARY_KEY } from './montageLibrary';
import { useLegacyTimeline } from './useLegacyTimeline';

describe('useLegacyTimeline: dashboard or editor', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('starts on the dashboard; opening, creating and the agent all land in the editor', () => {
    const { result } = renderHook(() => useLegacyTimeline('New montage', 'fr'));
    expect(result.current.editing).toBe(false);
    // A card opens its montage
    act(() => result.current.dashboard.onOpen(result.current.dashboard.montages[0]!.id));
    expect(result.current.editing).toBe(true);
    act(() => result.current.openDashboard());
    expect(result.current.editing).toBe(false);
    // A new montage takes the format picked for it, and is opened
    act(() => result.current.dashboard.onNew('9:16'));
    expect(result.current.editing).toBe(true);
    expect(result.current.dashboard.montages[0]!.format).toBe('9:16');
    expect(result.current.dashboard.currentMontageId).toBe(result.current.dashboard.montages[0]!.id);
    // The agent's scenario opens in the editor too (its voices are made there)
    act(() => result.current.openDashboard());
    act(() => void result.current.loadScenario('crash-to-ship'));
    expect(result.current.editing).toBe(true);
  });

  it("opens an agent's film as a NEW montage and never writes over the one that was open", () => {
    const { result } = renderHook(() => useLegacyTimeline('New montage', 'fr'));
    // The person opens a montage and edits it
    const openId = result.current.dashboard.montages[0]!.id;
    act(() => result.current.dashboard.onOpen(openId));
    act(() => result.current.props.setScenario((s) => ({ ...s, title: 'Mine' })));
    const mine = result.current.dashboard.montages.find((m) => m.id === openId)!;
    expect(mine.title).toBe('Mine');
    const count = result.current.dashboard.montages.length;
    // Back on the dashboard: the import itself must open the editor
    act(() => result.current.openDashboard());
    expect(result.current.editing).toBe(false);

    const film = parseTimelineJson(
      JSON.stringify({
        version: 2,
        title: 'Agent film',
        loop: false,
        format: '9:16',
        tracks: [
          { id: 'v1', clips: [{ id: 'a1', start: 0, duration: 2, mascot: 'cast:chubi', caption: 'Hello' }] },
          { id: 'v2', clips: [{ id: 'b1', start: 1, duration: 3, mascot: 'bip', caption: 'Hi' }] },
        ],
      })
    );
    let answer: ReturnType<typeof result.current.importMontage> | undefined;
    act(() => {
      answer = result.current.importMontage(film);
    });

    const { montages, currentMontageId } = result.current.dashboard;
    expect(montages).toHaveLength(count + 1);
    // The film is first, current, and what the editor shows
    expect(answer).toEqual({ montageId: montages[0]!.id, title: 'Agent film', tracks: 2, duration: 4 });
    expect(montages[0]).toMatchObject({ title: 'Agent film', tracks: 2, duration: 4, format: '9:16' });
    expect(currentMontageId).toBe(montages[0]!.id);
    expect(result.current.editing).toBe(true);
    expect(result.current.props.scenario.title).toBe('Agent film');
    // The montage open before is exactly as the person left it
    expect(montages.find((m) => m.id === openId)).toEqual(mine);
    // Both are kept across sessions
    const stored = JSON.parse(window.localStorage.getItem(LIBRARY_KEY) ?? '{}') as { items: Array<{ id: string; scenario?: { title: string } }> };
    expect(stored.items.find((m) => m.id === openId)?.scenario?.title).toBe('Mine');
    expect(stored.items.find((m) => m.id === answer!.montageId)?.scenario?.title).toBe('Agent film');
  });
});
