import { SubscriptionService, SubscriptionRepository, PaymentGateway, EmailService, Subscription } from '../src/subscriptionService';

describe('SubscriptionService', () => {
  // Arrange: Створення моків [cite: 948]
  let repo: jest.Mocked<SubscriptionRepository>;
  let payment: jest.Mocked<PaymentGateway>;
  let email: jest.Mocked<EmailService>;
  let service: SubscriptionService;

  beforeEach(() => {
    repo = { findByUserId: jest.fn(), create: jest.fn(), update: jest.fn() };
    payment = { charge: jest.fn() };
    email = { sendConfirmation: jest.fn() };
    service = new SubscriptionService(repo, payment, email);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  // Група 1: subscribe() [cite: 949]
  describe('subscribe()', () => {
    it('1. should create free subscription without payment', async () => {
      repo.findByUserId.mockResolvedValue(null);
      repo.create.mockImplementation(async (sub) => sub);
      email.sendConfirmation.mockResolvedValue();

      const result = await service.subscribe('user1', 'free'); // Act

      // Assert
      expect(payment.charge).not.toHaveBeenCalled();
      expect(repo.create).toHaveBeenCalledWith(expect.objectContaining({ plan: 'free', status: 'active' }));
      expect(result.plan).toBe('free');
    });

    it('2. should charge for premium subscription', async () => {
      repo.findByUserId.mockResolvedValue(null);
      payment.charge.mockResolvedValue(true);
      repo.create.mockImplementation(async (sub) => sub);

      await service.subscribe('user1', 'premium');

      expect(payment.charge).toHaveBeenCalledWith('user1', 20);
    });

    it('3. should throw error if active subscription already exists', async () => {
      repo.findByUserId.mockResolvedValue({ status: 'active' } as Subscription);
      await expect(service.subscribe('user1', 'free')).rejects.toThrow('Subscription already exists');
    });

    it('4. should throw error if payment fails', async () => {
      repo.findByUserId.mockResolvedValue(null);
      payment.charge.mockResolvedValue(false);
      await expect(service.subscribe('user1', 'basic')).rejects.toThrow('Payment failed');
    });

    it('5. should send email confirmation on success', async () => {
      repo.findByUserId.mockResolvedValue(null);
      repo.create.mockImplementation(async (sub) => sub);
      await service.subscribe('user1', 'free');
      expect(email.sendConfirmation).toHaveBeenCalled();
    });
  });

  // Група 2: upgrade()
  describe('upgrade()', () => {
    it('6. should upgrade basic to premium successfully', async () => {
      repo.findByUserId.mockResolvedValue({ plan: 'basic', status: 'active' } as Subscription);
      payment.charge.mockResolvedValue(true);
      repo.update.mockResolvedValue({ plan: 'premium', status: 'active' } as Subscription);

      const result = await service.upgrade('user1', 'premium');

      expect(payment.charge).toHaveBeenCalledWith('user1', 10); // 20 - 10
      expect(repo.update).toHaveBeenCalledWith('user1', { plan: 'premium' });
      expect(result.plan).toBe('premium');
    });

    it('7. should throw error if no active subscription', async () => {
      repo.findByUserId.mockResolvedValue(null);
      await expect(service.upgrade('user1', 'premium')).rejects.toThrow('No active subscription');
    });

    it('8. should throw error on downgrade attempt (edge case)', async () => {
      repo.findByUserId.mockResolvedValue({ plan: 'premium', status: 'active' } as Subscription);
      await expect(service.upgrade('user1', 'basic')).rejects.toThrow('Cannot downgrade or upgrade to same plan');
    });

    it('9. should throw error on upgrading to same plan', async () => {
      repo.findByUserId.mockResolvedValue({ plan: 'premium', status: 'active' } as Subscription);
      await expect(service.upgrade('user1', 'premium')).rejects.toThrow('Cannot downgrade');
    });

    it('10. should throw error if upgrade payment fails', async () => {
      repo.findByUserId.mockResolvedValue({ plan: 'basic', status: 'active' } as Subscription);
      payment.charge.mockResolvedValue(false);
      await expect(service.upgrade('user1', 'premium')).rejects.toThrow('Payment failed');
    });

    it('11. should send email on successful upgrade', async () => {
      repo.findByUserId.mockResolvedValue({ plan: 'basic', status: 'active' } as Subscription);
      payment.charge.mockResolvedValue(true);
      repo.update.mockResolvedValue({ plan: 'premium', status: 'active' } as Subscription);
      await service.upgrade('user1', 'premium');
      expect(email.sendConfirmation).toHaveBeenCalled();
    });
  });

  // Група 3: cancel()
  describe('cancel()', () => {
    it('12. should cancel active subscription', async () => {
      repo.findByUserId.mockResolvedValue({ status: 'active' } as Subscription);
      repo.update.mockResolvedValue({ status: 'cancelled' } as Subscription);

      const result = await service.cancel('user1');
      expect(repo.update).toHaveBeenCalledWith('user1', { status: 'cancelled' });
      expect(result.status).toBe('cancelled');
    });

    it('13. should throw error if no subscription found', async () => {
      repo.findByUserId.mockResolvedValue(null);
      await expect(service.cancel('user1')).rejects.toThrow('No subscription found');
    });

    it('14. should throw error if already cancelled (edge case)', async () => {
      repo.findByUserId.mockResolvedValue({ status: 'cancelled' } as Subscription);
      await expect(service.cancel('user1')).rejects.toThrow('Already cancelled');
    });

    it('15. should send cancellation email', async () => {
      repo.findByUserId.mockResolvedValue({ status: 'active' } as Subscription);
      repo.update.mockResolvedValue({ status: 'cancelled' } as Subscription);
      await service.cancel('user1');
      expect(email.sendConfirmation).toHaveBeenCalled();
    });
  });

  // Група 4: isFeatureAllowed()
  describe('isFeatureAllowed()', () => {
    it('16. should allow ads_free for basic plan', async () => {
      repo.findByUserId.mockResolvedValue({ plan: 'basic', status: 'active' } as Subscription);
      expect(await service.isFeatureAllowed('user1', 'ads_free')).toBe(true);
    });

    it('17. should deny 4k_video for basic plan', async () => {
      repo.findByUserId.mockResolvedValue({ plan: 'basic', status: 'active' } as Subscription);
      expect(await service.isFeatureAllowed('user1', '4k_video')).toBe(false);
    });

    it('18. should allow all features for premium', async () => {
      repo.findByUserId.mockResolvedValue({ plan: 'premium', status: 'active' } as Subscription);
      expect(await service.isFeatureAllowed('user1', '4k_video')).toBe(true);
    });

    it('19. should deny all if subscription is cancelled', async () => {
      repo.findByUserId.mockResolvedValue({ plan: 'premium', status: 'cancelled' } as Subscription);
      expect(await service.isFeatureAllowed('user1', '4k_video')).toBe(false);
    });
  });

  // Група 5: getRemainingDays()
  describe('getRemainingDays()', () => {
    it('20. should calculate correct remaining days', async () => {
      const futureDate = new Date();
      futureDate.setDate(futureDate.getDate() + 10);
      repo.findByUserId.mockResolvedValue({ status: 'active', expiresAt: futureDate } as Subscription);
      
      const days = await service.getRemainingDays('user1');
      expect(days).toBe(10);
    });

    it('21. should return 0 if subscription expired', async () => {
      const pastDate = new Date();
      pastDate.setDate(pastDate.getDate() - 5);
      repo.findByUserId.mockResolvedValue({ status: 'active', expiresAt: pastDate } as Subscription);
      
      expect(await service.getRemainingDays('user1')).toBe(0);
    });

    it('22. should return 0 if no active subscription', async () => {
      repo.findByUserId.mockResolvedValue(null);
      expect(await service.getRemainingDays('user1')).toBe(0);
    });
  });
});