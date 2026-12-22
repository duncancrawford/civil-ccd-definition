const { expect } = require('chai');
const dataProvider = require('../utils/dataProvider');

const profile = 'pvp-checker-profile';
const role = 'pvp-checker-reader';

const flags = ['details', 'details.flagCode', 'details.status', 'details.dateTimeCreated', 'details.dateTimeModified'];
const party = ['partyID', 'flags', ...flags.map(code => `flags.${code}`)];

// Every field and part of a field the profile reads, so an addition or a removal fails here.
const permissions = {
  SearchCriteria: ['SearchParties', 'SearchParties.Name', 'SearchParties.DateOfBirth'],
  caseFlags: flags,
  applicant1: party,
  applicant2: party,
  respondent1: party,
  respondent2: party,
  applicant1LitigationFriend: party,
  applicant2LitigationFriend: party,
  respondent1LitigationFriend: party,
  respondent2LitigationFriend: party,
  genericLitigationFriend: party,
  applicantWitnesses: party,
  applicantExperts: party,
  respondent1Witnesses: party,
  respondent1Experts: party,
  respondent2Witnesses: party,
  respondent2Experts: party,
  applicant1OrgIndividuals: party,
  applicant2OrgIndividuals: party,
  respondent1OrgIndividuals: party,
  respondent2OrgIndividuals: party,
  applicant1LRIndividuals: party,
  respondent1LRIndividuals: party,
  respondent2LRIndividuals: party
};

// CCD shows a part to every profile on the field once any other profile has a row for it, unless we have our own.
// A create only row hides it from us. It needs create on the field too, and a mapping that isn't read only.
const partyDetails = ['companyName', 'individualDateOfBirth', 'individualFirstName', 'individualLastName',
  'individualTitle', 'organisationName', 'partyEmail', 'partyName', 'partyPhone', 'partyTypeDisplayValue',
  'primaryAddress', 'soleTraderDateOfBirth', 'soleTraderFirstName', 'soleTraderLastName', 'soleTraderTitle',
  'soleTraderTradingAs', 'type', 'unavailableDates'];
const litigationFriendDetails = ['certificateOfSuitability', 'emailAddress', 'firstName', 'fullName',
  'hasSameAddressAsLitigant', 'lastName', 'phoneNumber', 'primaryAddress'];
const contactDetails = ['firstName', 'lastName', 'email', 'phone'];
const hidden = {
  applicant1: partyDetails,
  applicant2: partyDetails,
  respondent1: partyDetails,
  respondent2: partyDetails,
  applicant1LitigationFriend: litigationFriendDetails,
  applicant2LitigationFriend: litigationFriendDetails,
  respondent1LitigationFriend: litigationFriendDetails,
  respondent2LitigationFriend: litigationFriendDetails,
  applicant1OrgIndividuals: contactDetails,
  applicant2OrgIndividuals: contactDetails,
  respondent1OrgIndividuals: contactDetails,
  respondent2OrgIndividuals: contactDetails,
  applicant1LRIndividuals: contactDetails,
  respondent1LRIndividuals: contactDetails,
  respondent2LRIndividuals: contactDetails
};

const states = [
  'JUDICIAL_REFERRAL',
  'JUDGMENT_REQUESTED',
  'CASE_PROGRESSION',
  'HEARING_READINESS',
  'PREPARE_FOR_HEARING_CONDUCT_HEARING',
  'DECISION_OUTCOME',
  'All_FINAL_ORDERS_ISSUED',
  'CASE_STAYED',
  'CASE_SETTLED',
  'CASE_DISMISSED',
  'CASE_DISCONTINUED',
  'PROCEEDS_IN_HERITAGE_SYSTEM',
  'CLOSED'
];

const crudFor = row => [
  ...(row.UserRole === profile || row.AccessProfile === profile ? [row.CRUD] : []),
  ...((row.UserRoles || []).includes(profile) ? [row.CRUD] : []),
  ...(row.AccessControl || []).filter(control => control.UserRoles.includes(profile)).map(control => control.CRUD)
];

const grants = (sheet, env, key) => dataProvider.getConfig(`../../../../ccd-definition/${sheet}`, env)
  .flatMap(row => crudFor(row).map(crud => `${row.CaseTypeID}|${key(row)}|${crud}`))
  .sort();

dataProvider.exclusions.forEach((value, key) => {
  describe('PvpCheckerReader'.concat(': ', key, ' config'), () => {
    it('should map the role to its own profile on CIVIL only, not read only as CCD would then show the hidden parts', () => {
      const mappings = dataProvider.getConfig('../../../../ccd-definition/RoleToAccessProfiles', key)
        .filter(row => row.RoleName === role || row.AccessProfiles.split(',').includes(profile));

      expect(mappings).to.eql([{
        RoleName: role,
        Authorisation: '',
        CaseTypeID: 'CIVIL',
        AccessProfiles: profile,
        ReadOnly: 'N',
        Disabled: 'F',
        CaseAccessCategories: ''
      }]);
    });

    it('should only read the case type', () => {
      expect(grants('AuthorisationCaseType', key, () => '')).to.eql(['CIVIL||R']);
    });

    it('should only read the states a hearing can be in', () => {
      expect(grants('AuthorisationCaseState', key, row => row.CaseStateID))
        .to.eql(states.map(state => `CIVIL|${state}|R`).sort());
    });

    it('should only read the listed fields, with create where it hides a part', () => {
      expect(grants('AuthorisationCaseField', key, row => row.CaseFieldID))
        .to.eql(Object.keys(permissions).map(field => `CIVIL|${field}|${hidden[field] ? 'CR' : 'R'}`).sort());
    });

    it('should only read the listed parts of each field, and hide the rest', () => {
      expect(grants('AuthorisationComplexType', key, row => `${row.CaseFieldID}.${row.ListElementCode}`))
        .to.eql([
          ...Object.entries(permissions).flatMap(([field, codes]) => codes.map(code => `CIVIL|${field}.${code}|R`)),
          ...Object.entries(hidden).flatMap(([field, codes]) => codes.map(code => `CIVIL|${field}.${code}|C`))
        ].sort());
    });

    // One missing here and CCD shows us that part. One too many and CCD shows it to profiles it was hidden from.
    it('should hide exactly the unread parts that other profiles have a row for', () => {
      const others = dataProvider.getConfig('../../../../ccd-definition/AuthorisationComplexType', key)
        .filter(row => row.CaseTypeID === 'CIVIL' && permissions[row.CaseFieldID] && !crudFor(row).length)
        .filter(row => !permissions[row.CaseFieldID].includes(row.ListElementCode))
        .map(row => `${row.CaseFieldID}.${row.ListElementCode}`);

      expect([...new Set(others)].sort(), 'Give pvp-checker-profile its own create only row for each part another profile has a row for, or contact the PVP Checker team')
        .to.eql(Object.entries(hidden).flatMap(([field, codes]) => codes.map(code => `${field}.${code}`)).sort());
    });

    it('should have no access to any event', () => {
      expect(grants('AuthorisationCaseEvent', key, row => row.CaseEventID)).to.eql([]);
    });
  });
});
