/// <reference types="jest" />
jest.mock('uuid', () => ({
	v4: () => '00000000-0000-4000-8000-000000000000',
	validate: () => true
}));
import 'reflect-metadata';
import { ProjectService } from '../project/project.service';
import { WorkspaceService } from './workspace.service';

describe('WorkspaceService.entitySearch', () => {
	const rawProject = {
		id: 'proj-1',
		name: 'Project 1',
		organizationId: 'org-1',
		members: [
			{
				employeeId: 'emp-1',
				employee: {
					fullName: 'Alice Doe',
					user: { imageUrl: 'https://cdn.example.com/alice.png' }
				}
			},
			{
				employeeId: 'emp-2',
				employee: {
					fullName: 'Bob Smith',
					user: {}
				}
			}
		]
	};

	function createServices(projects = [rawProject]) {
		const projectService = Object.create(
			ProjectService.prototype
		) as ProjectService;
		Object.defineProperty(projectService, 'logger', {
			value: { error: () => undefined, warn: () => undefined }
		});
		Object.assign(projectService, {
			getExternalProject: jest.fn(async (id: string) =>
				projects.find((p) => p.id === id)
			),
			getExternalProjects: jest.fn(async () => projects),
			_userFavoriteService: {
				findEmployeeFavoriteEntityIds: jest.fn(async () => [])
			}
		});

		const workspaceService = Object.create(
			WorkspaceService.prototype
		) as WorkspaceService;
		Object.assign(workspaceService, {
			_projectService: projectService,
			handleApiError: (err: unknown) => {
				throw err;
			}
		});

		return { workspaceService, projectService };
	}

	it('returns user_mention objects with avatar URLs when project_id is provided', async () => {
		const { workspaceService } = createServices();

		const result = await workspaceService.entitySearch({
			project_id: 'proj-1',
			query_type: 'user_mention'
		} as any);

		expect(result).toEqual({
			user_mention: [
				{
					member__display_name: 'Alice Doe',
					member__id: 'emp-1',
					member__avatar_url: 'https://cdn.example.com/alice.png'
				},
				{
					member__display_name: 'Bob Smith',
					member__id: 'emp-2',
					member__avatar_url: null
				}
			]
		});
	});

	it('preserves member__avatar_url when searching without project_id', async () => {
		const { workspaceService } = createServices();

		const result = await workspaceService.entitySearch({
			query_type: 'user_mention'
		} as any);

		expect(result).toEqual({
			user_mention: [
				{
					member__display_name: 'Alice Doe',
					member__id: 'emp-1',
					member__avatar_url: 'https://cdn.example.com/alice.png'
				},
				{
					member__display_name: 'Bob Smith',
					member__id: 'emp-2',
					member__avatar_url: null
				}
			]
		});
	});

	it('keeps ProjectService.getProject defaulting to member IDs when memberReturnType is omitted', async () => {
		const { projectService } = createServices();

		const project = await projectService.getProject('proj-1', [
			'members.employee.user'
		]);

		expect(project.members).toEqual(['emp-1', 'emp-2']);
	});

	it('returns empty user_mention when project has no members or query_type is not user_mention', async () => {
		const { workspaceService } = createServices([
			{ ...rawProject, members: [] }
		]);

		expect(
			await workspaceService.entitySearch({
				project_id: 'proj-1',
				query_type: 'user_mention'
			} as any)
		).toEqual({ user_mention: [] });

		expect(
			await workspaceService.entitySearch({
				project_id: 'proj-1',
				query_type: 'other'
			} as any)
		).toEqual({ user_mention: [] });
	});
});
