import React from "react";
import Link from "next/link";
import Logo from "@/components/molecules/logo";

function Footer() {
  return (
    <footer className="bg-primary-darker text-white py-10 md:py-14 px-4 sm:px-6 md:px-10 lg:px-20">
      <div className="max-w-[1440px] mx-auto">
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-8 mb-10 text-center sm:text-left">
          {/* Logo & Summary */}
          <div className="flex flex-col items-center sm:items-start gap-4">
            <Logo variant="light" />
            <p className="text-pale-blue/80 text-sm leading-relaxed max-w-xs">
              B2B network for verified organizations to source vendors, run RFQs, and collaborate worldwide.
            </p>
          </div>

          {/* Company Links */}
          <div>
            <h4 className="text-pale-blue text-lg font-semibold mb-4">
              Company
            </h4>
            <div className="flex flex-col gap-3 text-pale-blue text-sm">
              <Link href="/about" className="hover:text-white hover:underline transition-colors">
                About Us
              </Link>
              <Link href="/services" className="hover:text-white hover:underline transition-colors">
                Our Services
              </Link>
              <Link href="/#pricing" className="hover:text-white hover:underline transition-colors">
                Pricing (3 Months Free)
              </Link>
              <Link href="/contact" className="hover:text-white hover:underline transition-colors">
                Contact Us
              </Link>
            </div>
          </div>

          {/* Platform Links */}
          <div>
            <h4 className="text-pale-blue text-lg font-semibold mb-4">
              Platform
            </h4>
            <div className="flex flex-col gap-3 text-pale-blue text-sm">
              <Link href="/signup-select" className="hover:text-white hover:underline transition-colors">
                Create Account
              </Link>
              <Link href="/login" className="hover:text-white hover:underline transition-colors">
                Sign In
              </Link>
              <Link href="/events" className="hover:text-white hover:underline transition-colors">
                Events
              </Link>
              <Link href="/rfq" className="hover:text-white hover:underline transition-colors">
                RFQ Marketplace
              </Link>
            </div>
          </div>

          {/* Support & Legal Links */}
          <div>
            <h4 className="text-pale-blue text-lg font-semibold mb-4">
              Support & Legal
            </h4>
            <div className="flex flex-col gap-3 text-pale-blue text-sm">
              <Link href="/help" className="hover:text-white hover:underline transition-colors">
                Help Center
              </Link>
              <Link href="/feedback" className="hover:text-white hover:underline transition-colors">
                Feedback
              </Link>
              <Link href="/report-issue" className="hover:text-white hover:underline transition-colors">
                Report an Issue
              </Link>
              <Link href="/privacy" className="hover:text-white hover:underline transition-colors">
                Privacy Policy
              </Link>
              <Link href="/terms" className="hover:text-white hover:underline transition-colors">
                Terms & Conditions
              </Link>
            </div>
          </div>
        </div>

        {/* Bottom Footer */}
        <div className="flex flex-col sm:flex-row justify-between items-center gap-4 pt-6 border-t border-white/10">
          <p className="text-off-white text-xs md:text-sm">
            © {new Date().getFullYear()} ComStag. All rights reserved.
          </p>
          <div className="flex items-center gap-6 text-xs text-pale-blue/80">
            <Link href="/privacy" className="hover:text-white transition-colors">
              Privacy
            </Link>
            <Link href="/terms" className="hover:text-white transition-colors">
              Terms
            </Link>
            <Link href="/contact" className="hover:text-white transition-colors">
              Support
            </Link>
          </div>
        </div>
      </div>
    </footer>
  );
}

export default Footer;
