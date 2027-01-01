/// <reference types="jest" />
jest.mock('uuid', () => ({
	v4: () => '00000000-0000-4000-8000-000000000000',
	validate: () => true
}));
jest.mock('../../../config/credentials', () => ({
	...jest.requireActual('../../../config/credentials'),
	currentTenantId: () => 'tenant-1',
	getCurrentTenantId: () => 'tenant-1',
	getCurrentOrganizationSlug: () => 'org-1'
}));
import 'reflect-metadata';
import { SearchIssuesService } from './search-issues.service';

describe('SearchIssuesService.findIssuesByOptions', () => {
	const task = (id: string, title: string, extra = {}) => ({
		id,
		title,
		number: Number(id),
		parentId: null,
		projectId: 'proj-1',
		project: { id: 'proj-1', name: 'Project 1', code: 'PRJ' },
		taskStatus: { name: 'Open', value: 'open' },
		...extra
	});
	const items = [
		task('1', 'Login page'),
		task('2', 'Payments'),
		task('3', 'Login with dates', { dueDate: new Date('2027-01-15') })
	];

	// Query params reach the service as strings
	async function search(options: Record<string, string>, tasks = items) {
		const service = Object.create(SearchIssuesService.prototype);
		Object.defineProperty(service, 'logger', {
			value: { error: () => undefined }
		});
		Object.assign(service, {
			path: '/tasks',
			apiFetch: jest.fn(async () => ({ data: { items: tasks } }))
		});
		const issues = await service.findIssuesByOptions('proj-1', options);
		return issues.map(({ name }: { name: string }) => name);
	}

	it('filters by text when adding existing issues to a cycle', async () => {
		expect(
			await search({
				search: 'login',
				cycle: 'true',
				workspace_search: 'false'
			})
		).toEqual(['Login page', 'Login with dates']);
	});

	it('filters by text when adding existing issues to a module', async () => {
		expect(
			await search({
				search: 'login',
				module: 'module-1',
				workspace_search: 'false'
			})
		).toEqual(['Login page', 'Login with dates']);
	});

	it('filters by text when adding issues without a target date in the calendar', async () => {
		expect(await search({ search: 'login', target_date: 'none' })).toEqual([
			'Login page'
		]);
	});

	it('keeps filtering by text when choosing a parent', async () => {
		expect(
			await search({ search: 'login', parent: 'true', issue_id: '2' })
		).toEqual(['Login page', 'Login with dates']);
	});

	it.each(['2', 'PRJ-2', 'prj-2'])(
		'finds an issue by its number (%s)',
		async (text) => {
			expect(await search({ search: text, cycle: 'true' })).toEqual([
				'Payments'
			]);
			expect(await search({ search: text, target_date: 'none' })).toEqual(
				['Payments']
			);
			expect(
				await search({ search: text, parent: 'true', issue_id: '1' })
			).toEqual(['Payments']);
			expect(
				await search({
					search: text,
					issue_relation: 'true',
					issue_id: '1'
				})
			).toEqual(['Payments']);
		}
	);

	it.each(['login 2', '2 login', 'OTHER-2', 'PRJ-22', 'PRJ-2 login'])(
		'does not use the number of an issue when the text is not its whole number or code (%s)',
		async (text) => {
			expect(await search({ search: text, cycle: 'true' })).toEqual([]);
			expect(await search({ search: text, target_date: 'none' })).toEqual(
				[]
			);
			expect(
				await search({ search: text, parent: 'true', issue_id: '1' })
			).toEqual([]);
			expect(
				await search({ search: text, sub_issue: 'true', issue_id: '1' })
			).toEqual([]);
			expect(
				await search({
					search: text,
					issue_relation: 'true',
					issue_id: '1'
				})
			).toEqual([]);
		}
	);

	it('still matches titles that contain a number', async () => {
		const withNumber = [...items, task('4', 'Login 2 steps')];
		expect(
			await search({ search: 'login 2', cycle: 'true' }, withNumber)
		).toEqual(['Login 2 steps']);
	});

	it.each([{}, { search: '' }])(
		'returns every issue without a search text (%j)',
		async (options) => {
			expect(await search({ ...options, cycle: 'true' })).toEqual([
				'Login page',
				'Payments',
				'Login with dates'
			]);
			expect(await search({ ...options, target_date: 'none' })).toEqual([
				'Login page',
				'Payments'
			]);
		}
	);
});
