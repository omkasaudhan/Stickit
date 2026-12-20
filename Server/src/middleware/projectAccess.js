import mongoose from 'mongoose';
import { Project } from '../models/Projects.js';
import { ApiError } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';

export function getMemberRole(project, userId) {
  const idStr = userId.toString();
  const member = project.members.find((m) => {
    const memberId = m.user?._id ? m.user._id.toString() : m.user.toString();
    return memberId === idStr;
  });
  return member ? member.role : null;
}

export async function assertProjectMembership(projectId, userId) {
  if (!mongoose.isValidObjectId(projectId)) {
    throw new ApiError(400, 'Invalid project ID');
  }

  const project = await Project.findById(projectId);
  if (!project) {
    throw new ApiError(404, 'Project not found');
  }

  const role = getMemberRole(project, userId);
  if (!role) {
    throw new ApiError(403, 'You do not have access to this project');
  }

  return { project, role };
}

export const requireProjectMember = asyncHandler(async (req, _res, next) => {
  const projectId = req.params.projectId;
  const { project, role } = await assertProjectMembership(projectId, req.user._id);
  req.project = project;
  req.memberRole = role;
  next();
});

export function requireProjectRole(...allowedRoles) {
  return (req, _res, next) => {
    if (!req.memberRole || !allowedRoles.includes(req.memberRole)) {
      return next(new ApiError(403, 'Insufficient permissions for this action'));
    }
    return next();
  };
}
