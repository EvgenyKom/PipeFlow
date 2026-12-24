import example from '../data/exampleProject.json' with { type: 'json' };
import velocities from '../data/velocities.json' with { type: 'json' };
import { newProject, openLine, saveLine } from '../projects/workspace.js';
import { decimal, prepareRequest } from './form.js';

function exampleLine(node, line) {
  const { minMS, maxMS } = velocities.purposes.find(item => item.id === line.purpose);
  return {
    manualPipeId: null, atmLocked: true,
    values: {
      name: line.name, pipeSystem: node.name, purpose: line.purpose, catalog: node.catalog,
      mode: 'pt', temp: decimal(line.temperatureC), flow: decimal(line.flowTH),
      pressure: decimal(line.pressureGaugeMPa), unit: 'mpa', atm: '101,325',
      vmin: decimal(minMS), vmax: decimal(maxMS),
    },
  };
}

// Сводки создаются той же версией расчётного ядра, которая открывает проект.
export async function createExampleProject(adapter) {
  const project = newProject(example.name, null);
  project.comment = example.comment;
  project.schedulePressureUnit = 'mpa';
  project.manualOrder = true;
  project.nodeNames = example.nodes.map(node => node.name);
  for (const node of example.nodes) {
    for (const line of node.lines) {
      project.activePipeId = null;
      project.draft = exampleLine(node, line);
      const { request } = prepareRequest(project.draft.values);
      const result = request && await adapter.calculatePipeline(request);
      if (!result?.ok || result.sto.blocked || !result.selected?.velocityAccepted) {
        throw new Error('Не удалось подобрать трубу для трубопровода «' + line.name + '».');
      }
      saveLine(project, result);
    }
  }
  openLine(project, project.pipelines[0]);
  return project;
}
