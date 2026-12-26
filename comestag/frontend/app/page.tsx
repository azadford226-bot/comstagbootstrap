import CompanyDetailsSection from "@/components/organisms/company_details";
import HeroSection from "@/components/organisms/hero-section";
import CTASection from "@/components/organisms/cta-section";
import Button from "@/components/atoms/button";
import { Check } from "lucide-react";

const ORGANIZATION_PLAN_BENEFITS = [
  "Full 3-month (90-day) free trial with unrestricted platform access",
  "Create and respond to RFQs, compare proposals, and award contracts",
  "Real-time B2B messaging, partner discovery, and opportunity matching",
  "Verified organization profile, portfolio showcase, and event hosting",
  "Cancel anytime with one click via Stripe Customer Portal",
];

export default function Home() {
  return (
    <div className="min-h-screen bg-white">
      <HeroSection />

      <CompanyDetailsSection />

      {/* View All Partners Button */}
      <section className="pb-12 md:pb-24 px-4">
        <div className="text-center">
          <Button type="partners" href="/dashboard">
            View All Partners →
          </Button>
        </div>
      </section>

      {/* Pricing Section */}
      <section id="pricing" className="py-16 md:py-24 px-4 bg-white border-t border-gray-100">
        <div className="max-w-4xl mx-auto">
          <div className="text-center mb-12">
            <span className="inline-block px-3.5 py-1 rounded-full bg-primary/10 text-primary text-sm font-semibold mb-3">
              Simple, Transparent Pricing
            </span>
            <h2 className="text-3xl md:text-4xl font-bold text-gray-900 mb-4">
              Start with 3 Months Free
            </h2>
            <p className="text-lg text-gray-600 max-w-2xl mx-auto">
              Create your company account today and enjoy full access for 90 days before your monthly plan begins.
            </p>
          </div>

          <div className="max-w-xl mx-auto bg-white border-2 border-primary/20 rounded-2xl shadow-lg overflow-hidden">
            <div className="bg-gradient-to-r from-primary-dark to-[#3f64c4] text-white p-8 text-center">
              <p className="text-sm font-semibold uppercase tracking-wider text-blue-100">
                Organization Membership
              </p>
              <div className="mt-3 flex items-baseline justify-center gap-2">
                <span className="text-5xl font-bold">$49</span>
                <span className="text-lg text-blue-100">USD / month</span>
              </div>
              <p className="mt-2 text-sm font-medium text-emerald-200">
                First 3 months (90 days) completely free · Cancel anytime
              </p>
            </div>
            <div className="p-8">
              <ul className="space-y-3.5 text-gray-700 text-sm sm:text-base mb-8">
                {ORGANIZATION_PLAN_BENEFITS.map((item) => (
                  <li key={item} className="flex items-start gap-3">
                    <Check className="w-5 h-5 text-emerald-600 mt-0.5 flex-none" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
              <div className="text-center">
                <Button href="/signup-select" className="w-full justify-center py-3 text-base">
                  Create Company Account — Start 3-Month Free Trial →
                </Button>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Events Section */}
      <section className="py-12 md:py-24 px-4 bg-gray-50">
        <div className="max-w-[1440px] mx-auto">
          <div className="text-center mb-12">
            <h2 className="text-3xl md:text-4xl font-bold text-gray-900 mb-4">
              Explore Events
            </h2>
            <p className="text-lg text-gray-600 max-w-2xl mx-auto">
              Discover and join upcoming events, workshops, and networking opportunities
            </p>
          </div>
          <div className="text-center">
            <Button href="/events">
              Browse All Events →
            </Button>
          </div>
        </div>
      </section>

      <CTASection />
    </div>
  );
}
