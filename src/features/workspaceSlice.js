import { createSlice } from '@reduxjs/toolkit';

const initialState = { currentWorkspace: null, user: null };
const slice = createSlice({
  name: 'workspace',
  initialState,
  reducers: {
    setWorkspace: (_state, { payload }) => ({ currentWorkspace: payload.workspace, user: payload.user }),
    clearWorkspace: () => initialState,
  },
});

export const { setWorkspace, clearWorkspace } = slice.actions;
export default slice.reducer;
