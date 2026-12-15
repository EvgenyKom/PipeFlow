import { calculatePipeline } from '../api/index.js';

export const localApiAdapter = Object.freeze({
  async calculatePipeline(request) {
    return calculatePipeline(request);
  },
});
