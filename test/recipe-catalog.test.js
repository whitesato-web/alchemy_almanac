import test from 'node:test';
import assert from 'node:assert/strict';
import {
	partitionRecipeCatalog,
	isOutdatedRecipeProduct,
	reconcileOutdatedRecipes,
	synchronizeCraftedInventory,
	synchronizeRecipeCatalog
} from '../src/recipe-catalog.js';

test('recipe catalog diagnostics retain only entries with one to nine concrete requirements', () => {
	const result = partitionRecipeCatalog([
		{ id: 'one', name: 'One', requiredKeywords: ['Life', '', '  '] },
		{ id: 'zero', name: 'Zero', requiredKeywords: ['', ' '] },
		{ id: 'many', name: 'Many', requiredKeywords: Array(10).fill('Fire') },
		{ id: 'wild', name: 'Wild', requiredKeywords: ['Air', 'Any'] }
	]);

	assert.deepEqual(result.validRecipes.map(recipe => recipe.id), ['one']);
	assert.deepEqual(result.skippedRecipes.map(recipe => [recipe.id, recipe.reason]), [
		['zero', 'No required keywords'],
		['many', 'More than nine required keywords'],
		['wild', 'Deprecated Any wildcard']
	]);
});

test('catalog synchronization updates saved recipes when their keyword requirements change', () => {
	const saved = [
		{
			id: 'potion-healing-life',
			name: 'Potion of Healing',
			requiredKeywords: ['Life', 'Fire'],
			outputKeywords: [],
			fullEffect: 'Keep saved recipe details'
		},
		{ id: 'custom-recipe', name: 'Custom Recipe', requiredKeywords: ['Fire'] }
	];
	const catalog = [{
		id: 'potion-healing-life',
		name: 'Potion of Healing',
		requiredKeywords: ['Life'],
		outputKeywords: [],
		Keywords: ['Restore'],
		outputType: 'potion'
	}];

	const result = synchronizeRecipeCatalog(saved, catalog);

	assert.deepEqual(result[0].requiredKeywords, ['Life']);
	assert.deepEqual(result[0].outputKeywords, ['Restore']);
	assert.equal(result[0].fullEffect, 'Keep saved recipe details');
	assert.equal(result[1], saved[1]);
});

test('crafted inventory profiles synchronize by ID or unique recipe name', () => {
	const recipes = [{
		id: 'potion-healing-life',
		name: 'Potion of Healing',
		requiredKeywords: ['Life'],
		outputKeywords: ['Restore']
	}];
	const inventory = [
		{ name: 'Potion of Healing', recipeId: 'potion-healing-life', category: 'concoction', keywords: [] },
		{ name: 'Potion of Healing', source: 'Craft', keywords: [] }
	];
	const result = synchronizeCraftedInventory(inventory, recipes);

	assert.deepEqual(result.map(item => item.keywords), [['Restore'], ['Restore']]);
	assert.equal(synchronizeCraftedInventory(result, recipes), result);
});

test('crafted inventory synchronizes output tags from its recipe', () => {
	const result = synchronizeCraftedInventory([{
		name: 'Tanglefoot Bag',
		recipeId: 'tanglefoot',
		category: 'concoction',
		crafted: true,
		outputType: 'Potion',
		isIntermediate: false,
		keywords: ['Life']
	}], [{
		id: 'tanglefoot',
		name: 'Tanglefoot Bag',
		outputType: 'Throwable',
		outputKeywords: ['Life']
	}]);

	assert.equal(result[0].outputType, 'Throwable');
	assert.equal(result[0].isIntermediate, false);
});

test('removed cached recipes become reviewable outdated records instead of active recipes', () => {
	const saved = [
		{ id: 'magic-stones', name: 'Oil of Magic Stones', requiredKeywords: ['Earth'], fullEffect: 'Old effect' },
		{ id: 'healing', name: 'Potion of Healing', requiredKeywords: ['Life'] }
	];
	const result = reconcileOutdatedRecipes(saved, {
		'magic-stones': { discovered: true, progress: 1 },
		'healing': { discovered: true, progress: 1 }
	}, [{
		id: 'healing',
		name: 'Potion of Healing',
		requiredKeywords: ['Life'],
		outputType: 'Potion'
	}]);

	assert.deepEqual(result.activeRecipes.map(recipe => recipe.id), ['healing']);
	assert.equal(result.outdated.length, 1);
	assert.equal(result.outdated[0].id, 'magic-stones');
	assert.equal(result.outdated[0].discovered, true);
	assert.equal(result.outdated[0].status, 'removed');
});

test('undiscovered custom recipes remain available without becoming outdated', () => {
	const result = reconcileOutdatedRecipes([{
		id: 'custom',
		name: 'Custom Mixture',
		requiredKeywords: ['Fire']
	}], {}, []);

	assert.deepEqual(result.activeRecipes.map(recipe => recipe.id), ['custom']);
	assert.equal(result.outdated.length, 0);
});

test('outdated recipes match inventory products by recipe ID and common name variants', () => {
	const removed = [{ id: 'pdf-recipe-021', name: 'Oil of Magic Stones' }];

	assert.equal(isOutdatedRecipeProduct({
		name: 'Stone Oil',
		recipeId: 'pdf-recipe-021'
	}, [], removed), true);
	assert.equal(isOutdatedRecipeProduct({
		name: 'Potion of Magic Stones'
	}, [], removed), true);
	assert.equal(isOutdatedRecipeProduct({
		name: 'Magic Stones Potion'
	}, [], removed), true);
	assert.equal(isOutdatedRecipeProduct({
		name: 'Healing Potion'
	}, [], removed), false);
});
