import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { env } from '../config/env.js';
import { removeUploadFile } from '../middleware/upload.js';
import { User } from '../models/User.js';
import { ApiError } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { escapeRegex, parseBody } from '../utils/validate.js';

const AVATAR_COLORS = [
  '#4f46e5',
  '#0891b2',
  '#059669',
  '#d97706',
  '#dc2626',
  '#7c3aed',
  '#db2777',
];

const registerSchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters').max(80),
  email: z.string().trim().email('Please provide a valid email address'),
  password: z.string().min(6, 'Password must be at least 6 characters').max(128),
});

const loginSchema = z.object({
  email: z.string().trim().email('Please provide a valid email address'),
  password: z.string().min(1, 'Password is required'),
});

const updateProfileSchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters').max(80).optional(),
  avatarColor: z.string().trim().regex(/^#[0-9a-fA-F]{6}$/, 'Invalid hex color').optional(),
  avatarUrl: z.string().trim().max(500).optional(),
});

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, 'Current password is required'),
  newPassword: z.string().min(6, 'New password must be at least 6 characters').max(128),
});

function signToken(userId) {
  return jwt.sign({ sub: userId.toString() }, env.jwtSecret, {
    expiresIn: env.jwtExpiresIn,
  });
}

function setAuthCookie(res, token) {
  res.cookie('stickit_token', token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: env.nodeEnv === 'production',
    maxAge: 7 * 24 * 60 * 60 * 1000,
  });
}

export const register = asyncHandler(async (req, res) => {
  const { name, email, password } = parseBody(registerSchema, req.body);
  const normalizedEmail = email.toLowerCase();

  const existing = await User.findOne({ email: normalizedEmail });
  if (existing) {
    throw new ApiError(409, 'An account with this email already exists');
  }

  const passwordHash = await bcrypt.hash(password, 10);
  const avatarColor =
    AVATAR_COLORS[Math.floor(Math.random() * AVATAR_COLORS.length)];

  const user = await User.create({
    name,
    email: normalizedEmail,
    passwordHash,
    avatarColor,
  });

  const token = signToken(user._id);
  setAuthCookie(res, token);

  res.status(201).json({
    user,
    token,
  });
});

export const login = asyncHandler(async (req, res) => {
  const { email, password } = parseBody(loginSchema, req.body);
  const normalizedEmail = email.toLowerCase();

  const user = await User.findOne({ email: normalizedEmail }).select(
    '+passwordHash'
  );
  if (!user) {
    throw new ApiError(401, 'Invalid email or password');
  }

  const isMatch = await user.comparePassword(password);
  if (!isMatch) {
    throw new ApiError(401, 'Invalid email or password');
  }

  const token = signToken(user._id);
  setAuthCookie(res, token);

  res.json({
    user: user.toJSON(),
    token,
  });
});

export const logout = asyncHandler(async (_req, res) => {
  res.clearCookie('stickit_token', {
    httpOnly: true,
    sameSite: 'lax',
    secure: env.nodeEnv === 'production',
  });
  res.json({ message: 'Logged out successfully' });
});

export const getMe = asyncHandler(async (req, res) => {
  res.json({ user: req.user });
});

export const updateProfile = asyncHandler(async (req, res) => {
  const data = parseBody(updateProfileSchema, req.body);

  if (data.name !== undefined) req.user.name = data.name;
  if (data.avatarColor !== undefined) req.user.avatarColor = data.avatarColor;
  if (data.avatarUrl !== undefined) {
    if (data.avatarUrl === '' && req.user.avatarUrl?.startsWith('/uploads/')) {
      removeUploadFile(req.user.avatarUrl);
    }
    req.user.avatarUrl = data.avatarUrl;
  }

  await req.user.save();
  res.json({ user: req.user });
});

export const uploadProfileAvatar = asyncHandler(async (req, res) => {
  if (!req.file) {
    throw new ApiError(400, 'Please select an image file to upload');
  }

  if (req.user.avatarUrl?.startsWith('/uploads/')) {
    removeUploadFile(req.user.avatarUrl);
  }

  req.user.avatarUrl = `/uploads/${req.file.filename}`;
  await req.user.save();

  res.json({ user: req.user });
});

export const changePassword = asyncHandler(async (req, res) => {
  const { currentPassword, newPassword } = parseBody(changePasswordSchema, req.body);

  const userWithPassword = await User.findById(req.user._id).select('+passwordHash');
  if (!userWithPassword) {
    throw new ApiError(404, 'User not found');
  }

  const isMatch = await userWithPassword.comparePassword(currentPassword);
  if (!isMatch) {
    throw new ApiError(401, 'Current password is incorrect');
  }

  userWithPassword.passwordHash = await bcrypt.hash(newPassword, 10);
  await userWithPassword.save();

  res.json({ message: 'Password updated successfully' });
});

export const searchUsers = asyncHandler(async (req, res) => {
  const query = typeof req.query.q === 'string' ? req.query.q.trim() : '';
  const filter = {
    _id: { $ne: req.user._id },
  };

  if (query.length > 0) {
    const safeRegex = new RegExp(escapeRegex(query), 'i');
    filter.$or = [{ name: safeRegex }, { email: safeRegex }];
  }

  const users = await User.find(filter)
    .select('name email avatarColor avatarUrl')
    .sort({ name: 1 })
    .limit(12);

  res.json({ users });
});
