import { CallNoteStatus, InteractionType } from '@/generated/prisma';
import { CallOutcome } from '../dto/log-call.dto';
import { buildCallActivityWhere } from './call-activity-filter.utils';

const REACHED = { metadata: { path: ['reached_owner'], equals: true } };

describe('buildCallActivityWhere', () => {
    it('adds nothing when no call filters are set', () => {
        expect(buildCallActivityWhere({})).toEqual([]);
    });

    it('has_calls=true requires any logged call', () => {
        expect(buildCallActivityWhere({ has_calls: true })).toEqual([
            { interactions: { some: { type: InteractionType.CALL } } },
        ]);
    });

    it('has_calls=false requires no logged calls', () => {
        expect(buildCallActivityWhere({ has_calls: false })).toEqual([
            { interactions: { none: { type: InteractionType.CALL } } },
        ]);
    });

    it('matches outcome, quick note and reached owner on the same call', () => {
        expect(
            buildCallActivityWhere({
                call_outcome: CallOutcome.CONNECTED,
                call_note_status: CallNoteStatus.CALL_LATER,
                call_reached_owner: true,
            }),
        ).toEqual([
            {
                interactions: {
                    some: {
                        type: InteractionType.CALL,
                        AND: [
                            { metadata: { path: ['outcome'], equals: CallOutcome.CONNECTED } },
                            { call_note_status: CallNoteStatus.CALL_LATER },
                            REACHED,
                        ],
                    },
                },
            },
        ]);
    });

    it('call_reached_owner=false means called but no call ever reached the owner', () => {
        expect(buildCallActivityWhere({ call_reached_owner: false })).toEqual([
            { interactions: { some: { type: InteractionType.CALL } } },
            { interactions: { none: { type: InteractionType.CALL, ...REACHED } } },
        ]);
    });

    it('combines reached_owner=false with criteria on the matching call', () => {
        expect(
            buildCallActivityWhere({ call_note_status: CallNoteStatus.GATEKEEPER, call_reached_owner: false }),
        ).toEqual([
            {
                interactions: {
                    some: { type: InteractionType.CALL, AND: [{ call_note_status: CallNoteStatus.GATEKEEPER }] },
                },
            },
            { interactions: { none: { type: InteractionType.CALL, ...REACHED } } },
        ]);
    });
});
