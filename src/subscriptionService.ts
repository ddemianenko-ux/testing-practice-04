export interface Subscription {
  userId: string;
  plan: 'free' | 'basic' | 'premium';
  status: 'active' | 'cancelled';
  expiresAt: Date;
}

export interface SubscriptionRepository {
  findByUserId(userId: string): Promise<Subscription | null>;
  create(sub: Subscription): Promise<Subscription>;
  update(userId: string, data: Partial<Subscription>): Promise<Subscription>;
}

export interface PaymentGateway {
  charge(userId: string, amount: number): Promise<boolean>;
}

export interface EmailService {
  sendConfirmation(userId: string, message: string): Promise<void>;
}

export class SubscriptionService {
  private planPrices = { free: 0, basic: 10, premium: 20 };
  private planRanks = { free: 0, basic: 1, premium: 2 };

  constructor(
    private repo: SubscriptionRepository,
    private payment: PaymentGateway,
    private email: EmailService
  ) {}

  // 1. Підписка на план
  async subscribe(userId: string, plan: 'free' | 'basic' | 'premium'): Promise<Subscription> {
    const existing = await this.repo.findByUserId(userId);
    if (existing && existing.status === 'active') {
      throw new Error('Subscription already exists');
    }

    const price = this.planPrices[plan];
    if (price > 0) {
      const success = await this.payment.charge(userId, price);
      if (!success) throw new Error('Payment failed');
    }

    const expiresAt = new Date();
    expiresAt.setDate(expiresAt.getDate() + 30); // Підписка на 30 днів

    const sub = await this.repo.create({ userId, plan, status: 'active', expiresAt });
    await this.email.sendConfirmation(userId, `Welcome to ${plan} plan`);
    
    return sub;
  }

  // 2. Підвищення плану
  async upgrade(userId: string, newPlan: 'basic' | 'premium'): Promise<Subscription> {
    const sub = await this.repo.findByUserId(userId);
    if (!sub || sub.status !== 'active') throw new Error('No active subscription');

    if (this.planRanks[newPlan] <= this.planRanks[sub.plan]) {
      throw new Error('Cannot downgrade or upgrade to same plan');
    }

    const priceDiff = this.planPrices[newPlan] - this.planPrices[sub.plan];
    const success = await this.payment.charge(userId, priceDiff);
    if (!success) throw new Error('Payment failed');

    const updated = await this.repo.update(userId, { plan: newPlan });
    await this.email.sendConfirmation(userId, `Upgraded to ${newPlan} plan`);
    
    return updated;
  }

  // 3. Скасування підписки
  async cancel(userId: string): Promise<Subscription> {
    const sub = await this.repo.findByUserId(userId);
    if (!sub) throw new Error('No subscription found');
    if (sub.status === 'cancelled') throw new Error('Already cancelled');

    const updated = await this.repo.update(userId, { status: 'cancelled' });
    await this.email.sendConfirmation(userId, 'Subscription cancelled');
    return updated;
  }

  // 4. Перевірка доступу до функцій
  async isFeatureAllowed(userId: string, feature: 'ads_free' | '4k_video'): Promise<boolean> {
    const sub = await this.repo.findByUserId(userId);
    if (!sub || sub.status !== 'active') return false;

    if (feature === 'ads_free') return sub.plan === 'basic' || sub.plan === 'premium';
    if (feature === '4k_video') return sub.plan === 'premium';
    
    return false;
  }

  // 5. Отримання кількості днів, що залишилися
  async getRemainingDays(userId: string): Promise<number> {
    const sub = await this.repo.findByUserId(userId);
    if (!sub || sub.status !== 'active') return 0;

    const now = new Date();
    const diffTime = sub.expiresAt.getTime() - now.getTime();
    const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
    
    return diffDays > 0 ? diffDays : 0;
  }
}