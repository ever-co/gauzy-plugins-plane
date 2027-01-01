import { NotFoundException, ValidationPipe } from '@nestjs/common';
import { getStatesTransformer, intakeStateId } from '../../config';
import { CyclesService } from '../cycles/cycles.service';
import { UpdateIssueDTO } from './dto';
import { IssuesService } from './issues.service';

jest.mock('uuid', () => ({ v4: () => '00000000-0000-4000-8000-000000000000' }));
jest.mock('../../config/credentials', () => ({
	...jest.requireActual('../../config/credentials'),
	currentEmployeeId: () => 'employee',
	currentTenantId: () => 'tenant',
	getCurrentOrganizationSlug: () => 'organization',
	getCurrentTenantId: () => 'tenant'
}));

const ISSUE_ID = '11111111-1111-4111-8111-111111111111';
const PROJECT_ID = '22222222-2222-4222-8222-222222222222';
const CYCLE_ID = '33333333-3333-4333-8333-333333333333';
const OTHER_CYCLE_ID = '55555555-5555-4555-8555-555555555555';
const OPEN_STATE_ID = '99999999-9999-4999-8999-999999999999';
const DONE_STATE_ID = '66666666-6666-4666-8666-666666666666';
const STARTED_STATE_ID = '77777777-7777-4777-8777-777777777777';
const MISSING_STATE_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const RELEASED_STATE_ID = '88888888-8888-4888-8888-888888888888';

/** What Gauzy stores for each state; `released` is a custom one, only marked as done by its flag. */
const STATUSES: Record<string, any> = {
	[DONE_STATE_ID]: { name: 'done', value: 'done', isDone: true },
	[STARTED_STATE_ID]: {
		name: 'in-progress',
		value: 'in-progress',
		isInProgress: true
	},
	[RELEASED_STATE_ID]: { name: 'released', value: 'released', isDone: true }
};

/** Gauzy stand-in: a PUT only changes the fields that are in the JSON it receives. */
function setup() {
	const stored: Record<string, any> = {
		id: ISSUE_ID,
		title: 'Issue 1',
		status: 'open',
		taskStatusId: OPEN_STATE_ID,
		number: 1,
		projectId: PROJECT_ID,
		organizationSprintId: CYCLE_ID,
		resolvedAt: '2026-12-14T00:00:00.000Z',
		modules: []
	};
	const logger = {
		value: { error: () => undefined, warn: () => undefined }
	};

	const issues: any = Object.create(IssuesService.prototype);
	issues.path = '/tasks';
	Object.defineProperty(issues, 'logger', logger);
	issues.findOne = async () => ({
		id: ISSUE_ID,
		name: stored.title,
		project_id: PROJECT_ID
	});
	issues.getExternalIssue = async () => ({ ...stored });
	issues._stateSerive = {
		getOne: async (id: string) => {
			if (!STATUSES[id]) {
				throw new NotFoundException('Task status not found');
			}
			return getStatesTransformer([{ id, ...STATUSES[id] }])[0];
		}
	};
	issues._issueLabelService = { getProjectIssueLabels: async () => [] };
	issues._projectService = {
		getExternalProject: async () => ({ members: [], modules: [] })
	};
	issues.apiFetch = jest.fn(async ({ body }: any) => {
		Object.assign(stored, JSON.parse(JSON.stringify(body)));
		return { data: { ...stored } };
	});

	const cycles: any = Object.create(CyclesService.prototype);
	Object.defineProperty(cycles, 'logger', logger);
	cycles._issueService = issues;

	return {
		issues: issues as IssuesService,
		cycles: cycles as CyclesService,
		apiFetch: issues.apiFetch as jest.Mock,
		stored
	};
}

const parse = (body: object): Promise<UpdateIssueDTO> =>
	new ValidationPipe().transform(body, {
		type: 'body',
		metatype: UpdateIssueDTO
	});

describe('IssuesService.update', () => {
	it('removes the issue from its cycle', async () => {
		const { cycles, stored } = setup();

		const issue = await cycles.removeIssueFromSprint(ISSUE_ID);

		expect(stored.organizationSprintId).toBeNull();
		expect(issue.cycle_id).toBeNull();
	});

	it('clears the completion date when the issue is reopened', async () => {
		const { issues, stored } = setup();

		await issues.update(
			ISSUE_ID,
			await parse({ state_id: STARTED_STATE_ID }),
			false
		);

		expect(stored.resolvedAt).toBeNull();
	});

	it.each([
		['done', DONE_STATE_ID],
		['a custom completed state', RELEASED_STATE_ID]
	])(
		'sets the completion date when the issue moves to %s',
		async (_name, state_id) => {
			const { issues, stored } = setup();
			stored.resolvedAt = null;

			await issues.update(ISSUE_ID, await parse({ state_id }), false);

			expect(stored.resolvedAt).toEqual(expect.any(String));
		}
	);

	it('moves the issue to another cycle', async () => {
		const { cycles, stored } = setup();

		await cycles.addIssuesToSprint(OTHER_CYCLE_ID, { issues: [ISSUE_ID] });

		expect(stored.organizationSprintId).toBe(OTHER_CYCLE_ID);
	});

	it('keeps the fields that the update does not name', async () => {
		const { issues, stored } = setup();

		await issues.update(ISSUE_ID, await parse({ name: 'Renamed' }), false);

		expect(stored).toMatchObject({
			title: 'Renamed',
			organizationSprintId: CYCLE_ID,
			resolvedAt: '2026-12-14T00:00:00.000Z'
		});
	});

	it('writes nothing when the state lookup fails', async () => {
		const { issues, stored, apiFetch } = setup();
		const before = { ...stored };

		await expect(
			issues.update(
				ISSUE_ID,
				await parse({ name: 'Renamed', state_id: MISSING_STATE_ID }),
				false
			)
		).rejects.toThrow(new NotFoundException('Task status not found'));

		expect(apiFetch).not.toHaveBeenCalled();
		expect(stored).toEqual(before);
	});

	it.each([
		['null', null],
		['empty', ''],
		['the intake "Triage" state', intakeStateId(PROJECT_ID)]
	])(
		'keeps the current state when state_id is %s',
		async (_name, state_id) => {
			const { issues, stored } = setup();

			await issues.update(
				ISSUE_ID,
				await parse({ name: 'Renamed', state_id }),
				false
			);

			expect(stored).toMatchObject({
				title: 'Renamed',
				status: 'open',
				taskStatusId: OPEN_STATE_ID,
				resolvedAt: '2026-12-14T00:00:00.000Z'
			});
		}
	);
});
