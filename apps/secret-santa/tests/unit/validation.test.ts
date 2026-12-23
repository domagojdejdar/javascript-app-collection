import { describe, it, expect } from 'vitest';
import {
  generateId,
  validateParticipantName,
  validateDrawName,
  sameName,
  validateGroupName,
  validateGroupConfiguration,
  validateMinimumParticipants,
  validateVerificationName,
  createParticipant,
  createGroup,
  getParticipantById,
} from '@/utils/validation';
import type { Participant, Group } from '@/types';

describe('validation utilities', () => {
  describe('generateId', () => {
    it('should generate a unique ID', () => {
      const id1 = generateId();
      const id2 = generateId();
      expect(id1).not.toBe(id2);
    });

    it('should generate IDs with timestamp and random parts', () => {
      const id = generateId();
      expect(id).toMatch(/^\d+-[a-z0-9]+$/);
    });
  });

  describe('validateParticipantName', () => {
    const existingParticipants: Participant[] = [
      { id: '1', name: 'Alice', createdAt: Date.now() },
      { id: '2', name: 'Bob', createdAt: Date.now() },
    ];

    it('should accept valid names', () => {
      const result = validateParticipantName('Charlie', existingParticipants);
      expect(result.isValid).toBe(true);
      expect(result.errorMessage).toBeUndefined();
    });

    it('should reject empty names', () => {
      const result = validateParticipantName('', existingParticipants);
      expect(result.isValid).toBe(false);
      expect(result.errorMessage).toBe('Name cannot be empty');
    });

    it('should reject names that are too short', () => {
      const result = validateParticipantName('A', existingParticipants);
      expect(result.isValid).toBe(false);
      expect(result.errorMessage).toBe('Name must be at least 2 characters long');
    });

    it('should reject names that are too long', () => {
      const longName = 'A'.repeat(51);
      const result = validateParticipantName(longName, existingParticipants);
      expect(result.isValid).toBe(false);
      expect(result.errorMessage).toBe('Name cannot exceed 50 characters');
    });

    it('should reject duplicate names (case-insensitive)', () => {
      const result = validateParticipantName('alice', existingParticipants);
      expect(result.isValid).toBe(false);
      expect(result.errorMessage).toBe('A participant with this name already exists');
    });

    it('should trim whitespace', () => {
      const result = validateParticipantName('  Charlie  ', existingParticipants);
      expect(result.isValid).toBe(true);
    });

    it('should allow names with hyphens and apostrophes', () => {
      const result1 = validateParticipantName("O'Brien", existingParticipants);
      const result2 = validateParticipantName('Mary-Jane', existingParticipants);
      expect(result1.isValid).toBe(true);
      expect(result2.isValid).toBe(true);
    });
  });

  describe('international names', () => {
    it.each([
      'Željko',
      'Đurđa',
      'Jürgen',
      'Zoë',
      'Z\u030Celjko',
      "O'Brien",
      'Ana-Marija 2',
    ])('accepts %s', (name) => {
      expect(validateParticipantName(name, []).isValid).toBe(true);
    });

    it.each(['<b>Ana</b>', 'ana@x.hr', 'Ana\nBcc'])('rejects %j', (name) => {
      expect(validateParticipantName(name, []).isValid).toBe(false);
    });

    it('treats composed and decomposed letters as the same name', () => {
      expect(sameName('Željko', 'z\u030Celjko ')).toBe(true);
      expect(
        validateParticipantName('Z\u030Celjko', [createParticipant('Željko')])
          .isValid
      ).toBe(false);
      expect(validateVerificationName('z\u030Celjko', 'Željko').isValid).toBe(
        true
      );
    });

    it('stores names in composed form', () => {
      expect(createParticipant(' Z\u030Celjko ').name).toBe('Željko');
    });
  });

  describe('validateDrawName', () => {
    it.each([
      ['A', false],
      [' ', false],
      ['AB', true],
      ['x'.repeat(60), true],
      ['x'.repeat(61), false],
      ['Ana\nBcc', false],
      ['Božić 2026 🎄', true],
    ])('%j -> %s', (name, valid) => {
      expect(validateDrawName(name).isValid).toBe(valid);
    });
  });

  describe('validateGroupName', () => {
    const existingGroups: Group[] = [
      { id: '1', name: 'Family', participantIds: [], createdAt: Date.now() },
    ];

    it('should accept valid group names', () => {
      const result = validateGroupName('Friends', existingGroups);
      expect(result.isValid).toBe(true);
    });

    it('should reject empty group names', () => {
      const result = validateGroupName('', existingGroups);
      expect(result.isValid).toBe(false);
    });

    it('should reject duplicate group names', () => {
      const result = validateGroupName('family', existingGroups);
      expect(result.isValid).toBe(false);
    });

    it('should reject group names that are too long', () => {
      const longName = 'A'.repeat(31);
      const result = validateGroupName(longName, existingGroups);
      expect(result.isValid).toBe(false);
    });
  });

  describe('validateGroupConfiguration', () => {
    const participants: Participant[] = [
      { id: '1', name: 'Alice', createdAt: Date.now() },
      { id: '2', name: 'Bob', createdAt: Date.now() },
      { id: '3', name: 'Charlie', createdAt: Date.now() },
    ];

    it('should accept valid group configuration', () => {
      const groups: Group[] = [
        { id: '1', name: 'Group1', participantIds: ['1', '2'], createdAt: Date.now() },
      ];
      const result = validateGroupConfiguration(groups, participants);
      expect(result.isValid).toBe(true);
    });

    it('should reject empty groups', () => {
      const groups: Group[] = [
        { id: '1', name: 'Empty', participantIds: [], createdAt: Date.now() },
      ];
      const result = validateGroupConfiguration(groups, participants);
      expect(result.isValid).toBe(false);
      expect(result.errorMessage).toContain('is empty');
    });

    it('should reject groups with only one member', () => {
      const groups: Group[] = [
        { id: '1', name: 'Single', participantIds: ['1'], createdAt: Date.now() },
      ];
      const result = validateGroupConfiguration(groups, participants);
      expect(result.isValid).toBe(false);
      expect(result.errorMessage).toContain('only one member');
    });

    it('should reject groups containing all participants', () => {
      const groups: Group[] = [
        { id: '1', name: 'All', participantIds: ['1', '2', '3'], createdAt: Date.now() },
      ];
      const result = validateGroupConfiguration(groups, participants);
      expect(result.isValid).toBe(false);
      expect(result.errorMessage).toContain('contains all participants');
    });
  });

  describe('validateMinimumParticipants', () => {
    it('should accept 2 or more participants', () => {
      const participants: Participant[] = [
        { id: '1', name: 'Alice', createdAt: Date.now() },
        { id: '2', name: 'Bob', createdAt: Date.now() },
      ];
      const result = validateMinimumParticipants(participants);
      expect(result.isValid).toBe(true);
    });

    it('should reject fewer than 2 participants', () => {
      const participants: Participant[] = [
        { id: '1', name: 'Alice', createdAt: Date.now() },
      ];
      const result = validateMinimumParticipants(participants);
      expect(result.isValid).toBe(false);
    });
  });

  describe('validateVerificationName', () => {
    it('should accept matching names', () => {
      const result = validateVerificationName('Alice', 'Alice');
      expect(result.isValid).toBe(true);
    });

    it('should accept matching names (case-insensitive)', () => {
      const result = validateVerificationName('alice', 'Alice');
      expect(result.isValid).toBe(true);
    });

    it('should reject non-matching names', () => {
      const result = validateVerificationName('Bob', 'Alice');
      expect(result.isValid).toBe(false);
    });

    it('should reject empty input', () => {
      const result = validateVerificationName('', 'Alice');
      expect(result.isValid).toBe(false);
    });
  });

  describe('createParticipant', () => {
    it('should create a participant with correct structure', () => {
      const participant = createParticipant('Alice');
      expect(participant).toHaveProperty('id');
      expect(participant).toHaveProperty('name', 'Alice');
      expect(participant).toHaveProperty('createdAt');
      expect(typeof participant.createdAt).toBe('number');
    });

    it('should trim whitespace from name', () => {
      const participant = createParticipant('  Bob  ');
      expect(participant.name).toBe('Bob');
    });
  });

  describe('createGroup', () => {
    it('should create a group with correct structure', () => {
      const group = createGroup('Family');
      expect(group).toHaveProperty('id');
      expect(group).toHaveProperty('name', 'Family');
      expect(group).toHaveProperty('participantIds');
      expect(group.participantIds).toEqual([]);
      expect(group).toHaveProperty('createdAt');
    });
  });

  describe('getParticipantById', () => {
    const participants: Participant[] = [
      { id: '1', name: 'Alice', createdAt: Date.now() },
      { id: '2', name: 'Bob', createdAt: Date.now() },
    ];

    it('should find participant by ID', () => {
      const result = getParticipantById('1', participants);
      expect(result).toBeDefined();
      expect(result?.name).toBe('Alice');
    });

    it('should return undefined for non-existent ID', () => {
      const result = getParticipantById('999', participants);
      expect(result).toBeUndefined();
    });
  });
});
