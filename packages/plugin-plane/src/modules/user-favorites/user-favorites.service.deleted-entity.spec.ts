/// <reference types="jest" />
jest.mock('uuid', () => ({
	v4: () => '00000000-0000-4000-8000-000000000000',
	validate: () => true
}));
import 'reflect-metadata';
import { Logger } from '@nestjs/common';
import { AxiosError } from 'axios';
import { of, throwError } from 'rxjs';
import { BaseEntityEnum } from '@ever-gauzy/plugin-integration-plane-models';
import { ApiFetchService } from '../api-fetch/api-fetch.service';
import { CyclesService } from '../cycles/cycles.service';
import { ProjectModuleService } from '../project-module/project-module.service';
import { ProjectService } from '../project/project.service';
import { IssueViewService } from '../views/view.service';
import { UserFavoritesService } from './user-favorites.service';

describe('UserFavoritesService.findEmployeeFavorites', () => {
	const favorites = [
		{
			id: 'fav-module',
			entity: BaseEntityEnum.OrganizationProjectModule,
			entityId: 'module-1'
		},
		{
			id: 'fav-project',
			entity: BaseEntityEnum.OrganizationProject,
			entityId: 'project-1'
		},
		{ id: 'fav-view', entity: BaseEntityEnum.TaskView, entityId: 'view-1' },
		{
			id: 'fav-cycle',
			entity: BaseEntityEnum.OrganizationSprint,
			entityId: 'cycle-1'
		}
	];
	const favoriteIds = favorites.map(({ id }) => id);

	/** Real services over a fake Gauzy API, where `failures` maps an entity id to the status its request fails with. */
	function createService(
		failures: Record<string, number> = {},
		items: unknown[] = favorites
	) {
		const httpService = {
			get: (url: string) => {
				const path = url.split('?')[0];
				if (path.endsWith('/favorite/employee')) {
					return of({ data: { items, total: items.length } });
				}

				const id = path.split('/').pop()!;
				const status = failures[id];
				if (status) {
					const response = {
						status,
						data: { message: `status ${status}` }
					} as any;
					return throwError(
						() =>
							new AxiosError(
								`status ${status}`,
								undefined,
								undefined,
								undefined,
								response
							)
					);
				}
				return of({ data: { id, name: id, members: [] } });
			}
		};
		const api = new ApiFetchService(httpService as any);
		const unused = undefined as any;
		const projectService = new ProjectService(unused, unused, unused, api);
		const service = new UserFavoritesService(
			api,
			new ProjectModuleService(api, unused, projectService, unused),
			projectService,
			new IssueViewService(unused, api),
			new CyclesService(api, unused, unused, unused)
		);
		Object.assign(projectService, { _userFavoriteService: service });

		return service;
	}

	beforeEach(() => {
		jest.spyOn(Logger.prototype, 'error').mockImplementation(
			() => undefined
		);
	});

	afterEach(() => {
		jest.restoreAllMocks();
	});

	it.each([
		['module', 'module-1', 'fav-module'],
		['project', 'project-1', 'fav-project'],
		['view', 'view-1', 'fav-view'],
		['cycle', 'cycle-1', 'fav-cycle']
	])(
		'keeps the other favorites when a favorite %s was deleted',
		async (_type, entityId, favoriteId) => {
			const result = await createService({
				[entityId]: 404
			}).findEmployeeFavorites();

			expect(result.map(({ id }) => id)).toEqual(
				favoriteIds.filter((id) => id !== favoriteId)
			);
		}
	);

	it('returns every favorite in order when all entities exist', async () => {
		const result = await createService().findEmployeeFavorites();

		expect(result.map(({ id }) => id)).toEqual(favoriteIds);
	});

	it('returns an empty list when there are no favorites', async () => {
		await expect(
			createService({}, []).findEmployeeFavorites()
		).resolves.toEqual([]);
	});

	it.each([
		['project-1', 403],
		['cycle-1', 500]
	])('still fails when %s answers %i', async (entityId, status) => {
		await expect(
			createService({ [entityId]: status }).findEmployeeFavorites()
		).rejects.toMatchObject({ status });
	});
});
