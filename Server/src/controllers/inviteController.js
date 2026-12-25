import crypto from 'node:crypto';
import mongoose from 'mongoose';
import { z } from 'zod';
import { env } from '../config/env.js';
import { ProjectInvite } from '../models/ProjectInvite.js';
import { Project } from '../models/Projects.js';
import { User } from '../models/User.js';
import { recordActivity } from '../utils/activity.js';
import { ApiError } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import {
  createAndEmitNotifications,
  emitToProject,
} from '../utils/notifications.js';
import { parseBody } from '../utils/validate.js';

const createInviteSchema = z.object({
  email: z.string().trim().email('Valid email required').optional(),
  role: z.enum(['admin', 'member']).optional().default('member'),
  expiresInDays: z.number().int().min(1).max(30).optional().default(7),
  maxUses: z.number().int().min(1).max(100).nullable().optional(),
});

function buildInviteUrl(token) {
  return `${env.clientUrl.replace(/\/+$/, '')}/invite/${token}`;
}

function isInviteUsable(invite) {
  if (!invite || invite.revoked) return false;
  if (invite.expiresAt && invite.expiresAt.getTime() <= Date.now()) return false;
  if (invite.maxUses !== null && invite.usesCount >= invite.maxUses) return false;
  return true;
}

export const listProjectInvites = asyncHandler(async (req, res) => {
  const invites = await ProjectInvite.find({
    project: req.project._id,
    revoked: false,
    expiresAt: { $gt: new Date() },
  })
    .populate('invitedBy', 'name email avatarColor avatarUrl')
    .sort({ createdAt: -1 });

  const enriched = invites
    .filter((inv) => inv.maxUses === null || inv.usesCount < inv.maxUses)
    .map((inv) => ({
      ...inv.toJSON(),
      inviteUrl: buildInviteUrl(inv.token),
    }));

  res.json({ invites: enriched });
});

export const createProjectInvite = asyncHandler(async (req, res) => {
  const data = parseBody(createInviteSchema, req.body);
  const normalizedEmail = data.email ? data.email.toLowerCase() : null;

  if (normalizedEmail) {
    const existingUser = await User.findOne({ email: normalizedEmail }).select('_id');
    if (existingUser) {
      const alreadyMember = req.project.members.some(
        (m) => m.user.toString() === existingUser._id.toString()
      );
      if (alreadyMember) {
        throw new ApiError(409, 'A user with this email is already a project member');
      }
    }
  }

  const token = crypto.randomBytes(24).toString('hex');
  const expiresAt = new Date(Date.now() + data.expiresInDays * 24 * 60 * 60 * 1000);
  const maxUses = data.maxUses ?? (normalizedEmail ? 1 : null);

  const invite = await ProjectInvite.create({
    project: req.project._id,
    invitedBy: req.user._id,
    email: normalizedEmail,
    role: data.role,
    token,
    expiresAt,
    maxUses,
  });

  const inviteUrl = buildInviteUrl(token);
  const populated = await ProjectInvite.findById(invite._id).populate(
    'invitedBy',
    'name email avatarColor avatarUrl'
  );

  if (normalizedEmail) {
    const registeredTarget = await User.findOne({ email: normalizedEmail }).select('_id');
    if (registeredTarget) {
      await createAndEmitNotifications({
        io: req.app.get('io'),
        recipientIds: [registeredTarget._id],
        senderId: req.user._id,
        type: 'project_invite',
        projectId: req.project._id,
        message: `${req.user.name} invited you to join "${req.project.title}"`,
      });
    }
    if (env.nodeEnv !== 'test') {
      console.log(`[Stickit Invite] Email invite for ${normalizedEmail}: ${inviteUrl}`);
    }
  }

  await recordActivity({
    io: req.app.get('io'),
    projectId: req.project._id,
    actorId: req.user._id,
    action: 'invite.created',
    summary: normalizedEmail
      ? `${req.user.name} created an email invite for ${normalizedEmail}`
      : `${req.user.name} created a shareable invite link`,
  });

  res.status(201).json({
    invite: {
      ...populated.toJSON(),
      inviteUrl,
    },
    inviteUrl,
  });
});

export const revokeProjectInvite = asyncHandler(async (req, res) => {
  const { inviteId } = req.params;
  if (!mongoose.isValidObjectId(inviteId)) {
    throw new ApiError(400, 'Invalid invite ID');
  }

  const invite = await ProjectInvite.findOneAndUpdate(
    { _id: inviteId, project: req.project._id },
    { revoked: true },
    { new: true }
  );

  if (!invite) {
    throw new ApiError(404, 'Invite not found');
  }

  res.json({ message: 'Invite revoked' });
});

export const getInviteDetails = asyncHandler(async (req, res) => {
  const { token } = req.params;
  const invite = await ProjectInvite.findOne({ token })
    .populate('project', 'title description color')
    .populate('invitedBy', 'name email avatarColor avatarUrl');

  if (!isInviteUsable(invite) || !invite.project) {
    throw new ApiError(404, 'This invite link is invalid, expired, or has been revoked');
  }

  res.json({
    invite: {
      token: invite.token,
      email: invite.email,
      role: invite.role,
      expiresAt: invite.expiresAt,
      project: invite.project,
      invitedBy: invite.invitedBy,
    },
  });
});

export const acceptInvite = asyncHandler(async (req, res) => {
  const { token } = req.params;
  const invite = await ProjectInvite.findOne({ token });

  if (!isInviteUsable(invite)) {
    throw new ApiError(404, 'This invite link is invalid, expired, or has been revoked');
  }

  if (invite.email && invite.email.toLowerCase() !== req.user.email.toLowerCase()) {
    throw new ApiError(
      403,
      `This invite was issued for ${invite.email}. Please sign in with that email address.`
    );
  }

  const project = await Project.findById(invite.project);
  if (!project) {
    throw new ApiError(404, 'Project no longer exists');
  }

  const alreadyMember = project.members.some(
    (m) => m.user.toString() === req.user._id.toString()
  );

  if (alreadyMember) {
    const populatedExisting = await Project.findById(project._id)
      .populate('owner', 'name email avatarColor avatarUrl')
      .populate('members.user', 'name email avatarColor avatarUrl');
    return res.json({ project: populatedExisting, alreadyMember: true });
  }

  project.members.push({ user: req.user._id, role: invite.role });
  await project.save();

  invite.usesCount += 1;
  await invite.save();

  const populated = await Project.findById(project._id)
    .populate('owner', 'name email avatarColor avatarUrl')
    .populate('members.user', 'name email avatarColor avatarUrl');

  const projectJson = populated.toJSON();
  projectJson.columns.sort((a, b) => a.position - b.position);

  emitToProject(req.app.get('io'), project._id, 'project:updated', {
    project: projectJson,
  });

  await createAndEmitNotifications({
    io: req.app.get('io'),
    recipientIds: [invite.invitedBy],
    senderId: req.user._id,
    type: 'project_invite',
    projectId: project._id,
    message: `${req.user.name} joined "${project.title}" via invite link`,
  });

  await recordActivity({
    io: req.app.get('io'),
    projectId: project._id,
    actorId: req.user._id,
    action: 'member.joined',
    summary: `${req.user.name} joined the project via invite`,
  });

  res.json({ project: projectJson, alreadyMember: false });
});
