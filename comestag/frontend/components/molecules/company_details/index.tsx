import React from "react";
import CompanyDetailsElement from "@/components/molecules/company_details_element/index";

function CompanyDetailsSection() {
  return (
    <>
      {/* Our Vision Section */}
      <CompanyDetailsElement title={<>Our Vision</>}>
        ComStag connects verified organizations across industries so buyers,
        vendors, startups, and investors can discover trusted partners, run
        structured sourcing, and grow together worldwide.
      </CompanyDetailsElement>

      {/* Our Mission Section - Right Side */}
      <CompanyDetailsElement title={<>Our Mission</>} alignmentVariant="right">
        We bring clarity and trust to B2B collaboration through verified
        company profiles, transparent RFQs, and real-time messaging that move
        teams from discovery to signed partnerships faster.
      </CompanyDetailsElement>

      {/* Who we are Section */}
      <CompanyDetailsElement title={<>Who we are</>}>
        We are a dedicated B2B collaboration platform combining partner
        discovery, RFQs, opportunities, and events so organizations can focus
        on delivering measurable business outcomes.
      </CompanyDetailsElement>
    </>
  );
}

export default CompanyDetailsSection;
