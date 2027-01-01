import { CyclesService } from './cycles.service';

jest.mock('uuid', () => ({ v4: () => '00000000-0000-4000-8000-000000000000' }));
jest.mock('../../config/credentials', () => ({
	...jest.requireActual('../../config/credentials'),
	currentEmployeeId: () => 'employee',
	getCurrentOrganizationSlug: () => 'organization',
	getCurrentTenantId: () => 'tenant'
}));

const PROJECT = 'project';

/** Gauzy stand-in: moving a task to a sprint updates the task and adds a history row, as `TaskService.update` does. */
function setup() {
	const sprints: Record<string, any> = {
		old: { id: 'old', endDate: '2020-01-14T00:00:00.000Z' },
		other: { id: 'other', endDate: '2999-01-14T00:00:00.000Z' },
		next: { id: 'next', endDate: '2999-01-28T00:00:00.000Z' }
	};
	const tasks: Record<string, any> = {};
	const histories: Record<string, any>[] = [];

	const addTask = (id: string, status = 'open') => {
		tasks[id] = { id, title: id, status, organizationSprintId: null };
	};
	const move = (id: string, sprintId: string) => {
		const task = tasks[id];
		histories.push({
			fromSprintId: task.organizationSprintId ?? sprintId,
			toSprintId: sprintId,
			task
		});
		task.organizationSprintId = sprintId;
	};
	const issuesIn = (sprintId: string) =>
		Object.values(tasks)
			.filter((task) => task.organizationSprintId === sprintId)
			.map((task) => task.id);

	const service: any = Object.create(CyclesService.prototype);
	service.path = '/organization-sprint';
	Object.defineProperty(service, 'logger', {
		value: { error: () => undefined, log: () => undefined }
	});
	service.apiFetch = async ({ method, path }: any) => {
		if (method !== 'GET') return { data: {} };
		const id = path.split('/').pop();
		return {
			data: {
				...sprints[id],
				tasks: Object.values(tasks).filter(
					(task) => task.organizationSprintId === id
				),
				fromSprintTaskHistories: histories.filter(
					(history) => history.fromSprintId === id
				),
				toSprintTaskHistories: histories.filter(
					(history) => history.toSprintId === id
				)
			}
		};
	};
	const update = jest.fn(async (id: string, input: any) =>
		move(id, input.cycle_id)
	);
	service._issueService = { update };

	return {
		service: service as CyclesService,
		tasks,
		addTask,
		move,
		issuesIn,
		update
	};
}

describe('CyclesService.transferCycleIssues', () => {
	it('moves the incomplete issues of the cycle and keeps the completed ones', async () => {
		const { service, addTask, move, issuesIn } = setup();
		addTask('open');
		addTask('finished', 'done');
		move('open', 'old');
		move('finished', 'old');

		await service.transferCycleIssues('old', 'next', PROJECT);

		expect(issuesIn('next')).toEqual(['open']);
		expect(issuesIn('old')).toEqual(['finished']);
	});

	it('leaves issues that were already moved to another cycle where they are', async () => {
		const { service, addTask, move, issuesIn } = setup();
		addTask('open');
		addTask('moved');
		move('open', 'old');
		move('moved', 'old');
		move('moved', 'other');

		await service.transferCycleIssues('old', 'next', PROJECT);

		expect(issuesIn('other')).toEqual(['moved']);
		expect(issuesIn('next')).toEqual(['open']);
	});

	it('does not put back in a cycle an issue that was removed from it', async () => {
		const { service, tasks, addTask, move, update } = setup();
		addTask('removed');
		move('removed', 'old');
		tasks.removed.organizationSprintId = null;

		await service.transferCycleIssues('old', 'next', PROJECT);

		expect(update).not.toHaveBeenCalled();
	});

	it('moves once an issue that left the cycle and came back', async () => {
		const { service, addTask, move, issuesIn, update } = setup();
		addTask('back');
		move('back', 'old');
		move('back', 'other');
		move('back', 'old');

		await service.transferCycleIssues('old', 'next', PROJECT);

		expect(issuesIn('next')).toEqual(['back']);
		expect(update).toHaveBeenCalledTimes(1);
	});
});
