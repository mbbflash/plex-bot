import { GoogleSpreadsheet } from 'google-spreadsheet';
import { JWT } from 'google-auth-library';
import environmentConfig from '../config/environment';
import { spreadsheetId } from '../config/spreadsheet';

export const createDocument = (
  serviceAccount = environmentConfig.googleServiceAccount(),
  documentId = spreadsheetId()
): GoogleSpreadsheet => {
  return new GoogleSpreadsheet(
    documentId,
    new JWT({
      email: serviceAccount.client_email,
      key: serviceAccount.private_key,
      scopes: ['https://www.googleapis.com/auth/spreadsheets'],
    })
  );
};
