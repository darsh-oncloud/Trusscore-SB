/**
 * @NApiVersion 2.x
 * @NScriptType MapReduceScript
 * @NModuleScope SameAccount
 *
 * TC - Employee Image Update  (script 3555)
 * Gets each employee's photo from BambooHR and sets it as the NetSuite employee image.
 * BambooHR API key is read from API Secret: custsecret_tc_bamboo_key
 */
define(['N/search', 'N/record', 'N/https', 'N/encode', 'N/file', 'N/log'],
function (search, record, https, encode, file, log) {

  var BAMBOO_URL = 'https://api.bamboohr.com/api/gateway.php/trusscore/v1/employees/';
  var PHOTO_FOLDER_ID = 61017;

  /** Builds "Basic base64(<key>:x)" from the API Secret - the key is never visible to the script. */
  function getAuthHeader() {
    var authKey = https.createSecureString({ input: '{custsecret_tc_bamboo_key}:x' });
    authKey.convertEncoding({ fromEncoding: encode.Encoding.UTF_8, toEncoding: encode.Encoding.BASE_64 });
    var authHeader = https.createSecureString({ input: 'Basic ' });
    authHeader.appendSecureString({ secureString: authKey, keepEncoding: true });
    return authHeader;
  }

  function getInputData() {
    return search.create({
      type: 'employee',
      filters: [
        ['image', 'isempty', ''],
        'AND',
        ['custentity_ds_bamboo_id', 'isnotempty', '']
        // 'AND', ['custentity_ds_bamboo_id', 'is', '686']   // <- test one employee
      ],
      columns: [
        search.createColumn({ name: 'custentity_ds_bamboo_id', summary: 'GROUP', label: 'BambooHR ID' }),
        search.createColumn({ name: 'internalid', summary: 'GROUP', label: 'Internal ID' })
      ]
    });
  }

  function map(context) {
    var empID, bambooID;
    try {
      var row = JSON.parse(context.value);
      empID = row.values['GROUP(internalid)'].value;
      bambooID = row.values['GROUP(custentity_ds_bamboo_id)'];

      var photoResp = https.get({
        url: BAMBOO_URL + bambooID + '/photo/original',
        headers: { 'Authorization': getAuthHeader() }
      });

      if (photoResp.code !== 200) {
        log.error('No photo / request failed', 'Employee ' + empID + ' / Bamboo ' + bambooID + ' - HTTP ' + photoResp.code);
        return;
      }

      var fileID = file.create({
        name: String(empID),
        fileType: file.Type.JPGIMAGE,
        contents: photoResp.body,
        encoding: file.Encoding.UTF8,
        folder: PHOTO_FOLDER_ID
      }).save();

      record.submitFields({ type: record.Type.EMPLOYEE, id: empID, values: { image: fileID } });
      log.audit('Image updated', 'Employee ' + empID + ' -> file ' + fileID);

    } catch (e) {
      log.error('Employee ' + empID + ' / Bamboo ' + bambooID, e);
    }
  }

  function summarize(summary) {
    if (summary.inputSummary.error) log.error('getInputData error', summary.inputSummary.error);
    summary.mapSummary.errors.iterator().each(function (key, err) {
      log.error('Map error ' + key, err);
      return true;
    });
    log.audit('Employee Image Update - done', 'Usage: ' + summary.usage + ', Yields: ' + summary.yields);
  }

  return {
    getInputData: getInputData,
    map: map,
    summarize: summarize
  };
});