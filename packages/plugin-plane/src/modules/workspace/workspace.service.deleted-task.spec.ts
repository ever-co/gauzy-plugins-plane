/// <reference types="jest" />
jest.mock('uuid', () => ({
	v4: () => '00000000-0000-4000-8000-000000000000',
	validate: () => true
}));
import 'reflect-metadata';
import { Logger } from '@nestjs/common';
import { AxiosError } from 'axios';
import { ActionTypeEnum } from '@ever-gauzy/plugin-integration-plane-models';
import { WorkspaceService } from './workspace.service';

describe('WorkspaceService lists that reference deleted tasks', () => {
	const log = {
		employeeId: 'employee-1',
		action: ActionTypeEnum.Updated,
		updatedFields: ['title'],
		previousValues: [{ title: 'old' }],
		updatedValues: [{ title: 'new' }]
	};

	/** `failures` maps a task id to the status its request fails with. */
	function createService(failures: Record<string, number> = {}) {
		const service = Object.create(
			WorkspaceService.prototype
		) as WorkspaceService;
		Object.assign(service, {
			_notificationService: {
				findAll: async () => [
					{ id: 'notification-1', entityId: 'task-1' },
					{ id: 'notification-2', entityId: 'task-2' }
				]
			},
			_activityService: {
				findAll: async () => [
					{
						...log,
						id: 'log-1',
						entityId: 'task-1',
						createdAt: '2026-12-02'
					},
					{
						...log,
						id: 'log-2',
						entityId: 'task-2',
						createdAt: '2026-12-01'
					}
				]
			},
			_issueService: {
				getExternalIssue: async (id: string) => {
					const status = failures[id];
					if (status) {
						const response = {
							status,
							data: { message: `status ${status}` }
						} as any;
						throw new AxiosError(
							`status ${status}`,
							undefined,
							undefined,
							undefined,
							response
						);
					}
					return {
						id,
						title: id,
						projectId: 'project-1',
						project: { id: 'project-1', members: [] }
					};
				},
				getIssueCommentDetails: async (id: string) => ({
					actor: { id: 'employee-1' },
					issue: { id },
					project: { id: 'project-1' },
					workspace: { id: 'workspace-1' }
				})
			}
		});

		return service;
	}

	const notificationIds = async (service: WorkspaceService) => {
		const { results, total_count } = await service.findUserNotification();
		expect(total_count).toBe(results.length);
		return results.map(({ id }) => id);
	};
	const activityIssueIds = async (
		service: WorkspaceService,
		length?: number
	) =>
		(await service.findRecentIssueActivity(length)).map(
			(activity: any) => activity.issue_detail.id
		);

	beforeEach(() => {
		jest.spyOn(Logger.prototype, 'error').mockImplementation(
			() => undefined
		);
	});

	afterEach(() => {
		jest.restoreAllMocks();
	});

	it('keeps the other notifications when a task was deleted', async () => {
		expect(await notificationIds(createService())).toEqual([
			'notification-1',
			'notification-2'
		]);
		expect(await notificationIds(createService({ 'task-1': 404 }))).toEqual(
			['notification-2']
		);
	});

	it('still fails to list notifications on any other error', async () => {
		await expect(
			createService({ 'task-1': 500 }).findUserNotification()
		).rejects.toMatchObject({ status: 500 });
	});

	it('keeps the other activities when a task was deleted', async () => {
		expect(await activityIssueIds(createService())).toEqual([
			'task-1',
			'task-2'
		]);
		expect(
			await activityIssueIds(createService({ 'task-1': 404 }))
		).toEqual(['task-2']);
		expect(
			await activityIssueIds(createService({ 'task-1': 404 }), 1)
		).toEqual(['task-2']);
	});

	it('still fails to list activities on any other error', async () => {
		await expect(
			createService({ 'task-1': 500 }).findRecentIssueActivity()
		).rejects.toMatchObject({ status: 500 });
	});
});
