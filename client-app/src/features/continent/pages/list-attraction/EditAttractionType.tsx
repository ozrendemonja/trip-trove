import { SelectField } from "../../../../shared/ui/forms/SelectField";
import EditProperty from "../../../../shared/list-element/ui/edit-property/EditProperty";
import { EditAttractionTypeProps } from "./ListAttraction.types";
import { AttractionType } from "../../domain/Attraction.types";
import { useAttractionTypeFormField } from "../add-attraction/AddAttraction.config";
import { changeAttractionType } from "../../infra/ManagerApi";
import { useEditAttractionTypeStyles } from "./EditAttractionType.styles";

const typeOptions = Object.values(AttractionType)
  .filter((x) => typeof x !== "number")
  .map((category) => ({
    value: category,
    label: category
  }));

const EditAttractionType: React.FunctionComponent<EditAttractionTypeProps> = (
  props
) => {
  const classes = useEditAttractionTypeStyles();
  const { formFields, isFormValid } = useAttractionTypeFormField();

  return (
    <EditProperty
      editIconAriaLabel={`Change attraction type from ${props.type}`}
      text={props.type}
      onUpdateClick={async () => {
        if (!formFields.type.value) return false;
        await changeAttractionType(
          String(props.attractionId),
          formFields.type.value
        );
        props.onUpdateClick();
      }}
      isFormValid={isFormValid}
    >
      <SelectField
        {...formFields.type}
        choices={typeOptions}
        className={classes.select}
      />
    </EditProperty>
  );
};

export default EditAttractionType;
